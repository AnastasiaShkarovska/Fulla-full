package ua.fulla.payments;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.Base64;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;

/**
 * Encrypts the brands' LiqPay private keys at rest (ADR-0033): AES-256-GCM with a random 12-byte
 * IV per value, stored as {@code v1:} + base64(IV ‖ ciphertext ‖ tag). The key is the env
 * {@code FULLA_SECRETS_KEY} (base64 of 32 bytes). Without it: the {@code prod} profile refuses to
 * start, the {@code dev} profile generates one into {@code .data/secrets.key} (next to the
 * embedded database, git-ignored), anything else (tests) uses a random key for this run.
 */
@Component
class KeyCipher {

    private static final Logger log = LoggerFactory.getLogger(KeyCipher.class);
    private static final String PREFIX = "v1:";
    private static final int IV_BYTES = 12;
    private static final int TAG_BITS = 128;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final SecretKeySpec key;

    @Autowired
    KeyCipher(@Value("${fulla.secrets.key:}") String configured,
            @Value("${fulla.secrets.dev-key-file:.data/secrets.key}") String devKeyFile,
            Environment environment) {
        this.key = new SecretKeySpec(resolve(configured, Path.of(devKeyFile),
            Arrays.asList(environment.getActiveProfiles())), "AES");
    }

    /** For tests: a cipher with this exact key. */
    KeyCipher(byte[] key) {
        this.key = new SecretKeySpec(check(key), "AES");
    }

    private static byte[] resolve(String configured, Path devKeyFile, java.util.List<String> profiles) {
        if (!configured.isBlank()) {
            return check(decode(configured, "FULLA_SECRETS_KEY"));
        }
        if (profiles.contains("prod")) {
            throw new IllegalStateException("FULLA_SECRETS_KEY is required in the prod profile"
                + " (base64 of 32 random bytes, e.g. `openssl rand -base64 32`)");
        }
        if (profiles.contains("dev")) {
            try {
                if (Files.exists(devKeyFile)) {
                    return check(decode(Files.readString(devKeyFile, StandardCharsets.US_ASCII).strip(),
                        devKeyFile.toString()));
                }
                byte[] fresh = random(32);
                Files.createDirectories(devKeyFile.toAbsolutePath().getParent());
                Files.writeString(devKeyFile, Base64.getEncoder().encodeToString(fresh), StandardCharsets.US_ASCII);
                log.info("Generated a development secrets key in {}", devKeyFile.toAbsolutePath());
                return fresh;
            } catch (IOException e) {
                throw new IllegalStateException("Can't read or write " + devKeyFile, e);
            }
        }
        log.warn("FULLA_SECRETS_KEY is not set: brand payment keys are encrypted with a key of this run only");
        return random(32);
    }

    private static byte[] decode(String base64, String source) {
        try {
            return Base64.getDecoder().decode(base64.strip());
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException(source + " is not base64", e);
        }
    }

    private static byte[] check(byte[] key) {
        if (key.length != 32) {
            throw new IllegalStateException("The secrets key must be 32 bytes (AES-256), got " + key.length);
        }
        return key;
    }

    private static byte[] random(int bytes) {
        byte[] value = new byte[bytes];
        RANDOM.nextBytes(value);
        return value;
    }

    String encrypt(String plain) {
        try {
            byte[] iv = random(IV_BYTES);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, iv));
            byte[] sealed = cipher.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            byte[] out = new byte[iv.length + sealed.length];
            System.arraycopy(iv, 0, out, 0, iv.length);
            System.arraycopy(sealed, 0, out, iv.length, sealed.length);
            return PREFIX + Base64.getEncoder().encodeToString(out);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("Encryption failed", e);
        }
    }

    /** @throws IllegalStateException a value of another key or tampered with (GCM tag check) */
    String decrypt(String stored) {
        if (stored == null || !stored.startsWith(PREFIX)) {
            throw new IllegalStateException("Not an encrypted value");
        }
        try {
            byte[] all = Base64.getDecoder().decode(stored.substring(PREFIX.length()));
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(TAG_BITS, all, 0, IV_BYTES));
            return new String(cipher.doFinal(all, IV_BYTES, all.length - IV_BYTES), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | IllegalArgumentException e) {
            throw new IllegalStateException("The value can't be decrypted with this key", e);
        }
    }
}
