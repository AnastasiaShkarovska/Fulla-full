package ua.fulla.catalogimport;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import ua.fulla.common.ApiException;
import ua.fulla.common.AttemptLimiter;
import ua.fulla.common.ErrorCode;
import ua.fulla.common.SessionAccount;

/**
 * {@code POST /api/brand/import/csv} (api.md §2.1, ADR-0017 addendum (3)): multipart field
 * {@code file}. ROLE_BRAND and the CSRF token are required by SecurityConfig. A few uploads per
 * minute and IP address (each may open up to 5000 photo URLs); above it {@code 429}.
 */
@RestController
class CsvImportController {

    private final CsvImportService service;
    private final AttemptLimiter limiter;

    CsvImportController(CsvImportService service,
            @Value("${fulla.csv-import.max-uploads-per-minute:10}") int maxUploadsPerMinute) {
        this.service = service;
        this.limiter = AttemptLimiter.perMinute(maxUploadsPerMinute, "Too many CSV uploads, try again in a minute");
    }

    @PostMapping("/api/brand/import/csv")
    CsvImportService.Report upload(@AuthenticationPrincipal SessionAccount brand,
            @RequestParam(name = "file", required = false) MultipartFile file, HttpServletRequest request)
            throws IOException {
        limiter.check(request);
        if (file == null || file.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.CSV_INVALID, "The file is missing or empty");
        }
        if (file.getSize() > CsvImportService.MAX_BYTES) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.CSV_INVALID, "The file must be at most 1 MB");
        }
        return service.importFile(brand.accountId(), file.getBytes());
    }
}
