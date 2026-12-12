package ua.fulla.catalogimport;

import java.time.Duration;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import ua.fulla.brandprofile.BrandProfileService;
import ua.fulla.catalogimport.CsvProducts.Column;
import ua.fulla.catalogimport.CsvProducts.Photo;
import ua.fulla.catalogimport.CsvProducts.Problem;
import ua.fulla.catalogimport.CsvProducts.RowError;
import ua.fulla.catalogimport.CsvProducts.ValidRow;
import ua.fulla.common.ApiException;
import ua.fulla.common.ErrorCode;
import ua.fulla.products.BrandImportedCard;
import ua.fulla.products.CsvImportedCard;
import ua.fulla.products.GenderClassifier;
import ua.fulla.products.ProductService;

/**
 * {@code POST /api/brand/import/csv} (ADR-0017, addendum 2026-12-02 (3)): a brand without an
 * online shop uploads its products as a table. One row = one product, matched by «Артикул».
 * <ol>
 *   <li>The file: ≤ 1 MB, text (UTF-8 / windows-1251, {@code ,} / {@code ;}), a header with
 *       every required column, 1…1000 product rows — otherwise {@code 400 CSV_INVALID} (a
 *       missing column is reported as a row-1 problem instead, nothing imported).</li>
 *   <li>Each row is checked; a row with problems is skipped and reported, the rest go on.</li>
 *   <li>Photos are opened ({@link PhotoCheck}, at most 8 at once, within a time budget); a URL
 *       the brand's CSV cards already store is not opened again. One that runs out of the budget
 *       is accepted unchecked and counted.</li>
 *   <li>Valid rows: an existing CSV card of the «Артикул» takes the file's values (also when
 *       Published); a new one becomes a Draft. Nothing is published.</li>
 *   <li>The brand's CSV cards whose «Артикул» is not in the file become «Немає у файлі» (Draft,
 *       out of the feed). Never deleted; cards from the site or made by hand are not touched.</li>
 * </ol>
 */
@Service
class CsvImportService {

    static final int MAX_BYTES = 1024 * 1024;
    static final int MAX_ROWS = 1000;
    static final int PARALLEL_PHOTO_CHECKS = 8;

    /** The answer: what happened to the file's rows, and every problem by row and column. */
    record Report(
            int rows,
            int created,
            int updated,
            int unchanged,
            int skipped,
            int notInFile,
            int unpublished,
            int photosUnchecked,
            List<RowError> errors) {

        Report {
            errors = List.copyOf(errors);
        }
    }

    private final BrandProfileService profiles;
    private final ProductService products;
    private final PhotoCheck photoCheck;
    private final Duration photoBudget;

    CsvImportService(BrandProfileService profiles, ProductService products, PhotoCheck photoCheck,
            @Value("${fulla.csv-import.photo-check-budget:60s}") Duration photoBudget) {
        this.profiles = profiles;
        this.products = products;
        this.photoCheck = photoCheck;
        this.photoBudget = photoBudget;
    }

    Report importFile(UUID brandId, byte[] bytes) {
        if (profiles.get(brandId).name() == null) {
            throw new ApiException(HttpStatus.CONFLICT, ErrorCode.PROFILE_INCOMPLETE,
                "Save the brand name before importing");
        }
        if (bytes.length == 0 || bytes.length > MAX_BYTES) {
            throw invalid("The file must have 1 byte to 1 MB");
        }
        CsvTable table = CsvTable.parse(bytes).orElseThrow(() -> invalid("The file is not text"));
        List<CsvTable.Row> rows = table.rows().stream().filter(row -> !row.isBlank()).toList();
        if (rows.isEmpty()) {
            throw invalid("The file has no header row");
        }
        CsvProducts.Header header = CsvProducts.header(rows.get(0));
        List<CsvTable.Row> productRows = rows.subList(1, rows.size());
        if (header.positions().isEmpty()) {
            throw invalid("The first row is not the template's header");
        }
        if (productRows.size() > MAX_ROWS) {
            throw invalid("At most " + MAX_ROWS + " product rows");
        }
        List<Column> missing = header.missing();
        if (!missing.isEmpty()) {
            int headerRow = rows.get(0).number();
            return new Report(productRows.size(), 0, 0, 0, productRows.size(), 0, 0, 0,
                missing.stream().map(column -> RowError.of(headerRow, column, Problem.MISSING_COLUMN)).toList());
        }
        if (productRows.isEmpty()) {
            throw invalid("The file has no product rows");
        }

        List<RowError> errors = new ArrayList<>();
        List<ValidRow> valid = new ArrayList<>();
        Set<String> skusInFile = new LinkedHashSet<>();
        for (CsvTable.Row row : productRows) {
            CsvProducts.Result result = CsvProducts.row(header, row);
            List<RowError> rowErrors = new ArrayList<>(result.errors());
            String sku = result.sku();
            if (sku != null && sku.codePointCount(0, sku.length()) <= CsvProducts.SKU_MAX && !skusInFile.add(sku)) {
                rowErrors.add(RowError.of(row.number(), Column.SKU, Problem.DUPLICATE_SKU));
            }
            if (rowErrors.isEmpty()) {
                valid.add(result.valid());
            } else {
                errors.addAll(rowErrors);
            }
        }

        Map<String, Boolean> photos = checkPhotos(brandId, valid);
        int created = 0;
        int updated = 0;
        int unchanged = 0;
        int skipped = (int) errors.stream().map(RowError::row).distinct().count();
        for (ValidRow row : valid) {
            List<RowError> photoErrors = row.photos().stream()
                .filter(photo -> Boolean.FALSE.equals(photos.get(photo.url())))
                .map(photo -> RowError.of(row.row(), photo.column(), Problem.PHOTO_NOT_IMAGE))
                .toList();
            if (!photoErrors.isEmpty()) {
                errors.addAll(photoErrors);
                skipped++;
                continue;
            }
            BrandImportedCard.Result result = products.storeCsvImported(card(brandId, row));
            switch (result) {
                case CREATED -> created++;
                case UPDATED -> updated++;
                case UNCHANGED -> unchanged++;
                case NOT_CREATED -> {
                    errors.add(RowError.of(row.row(), null, Problem.NOT_SAVED));
                    skipped++;
                }
            }
        }
        CsvImportedCard.NotInFile notInFile = products.markNotInCsvFile(brandId, skusInFile);
        int unchecked = (int) photos.values().stream().filter(value -> value == null).count();
        errors.sort(Comparator.comparingInt(RowError::row));
        return new Report(productRows.size(), created, updated, unchanged, skipped, notInFile.marked(),
            notInFile.unpublished(), unchecked, errors);
    }

    private static CsvImportedCard card(UUID brandId, ValidRow row) {
        List<String> urls = row.photos().stream().map(Photo::url).toList();
        return new CsvImportedCard(brandId, row.sku(), row.name(), row.priceUah(), row.oldPriceUah(),
            row.saleEndsAt(), urls.get(0),
            urls.subList(1, urls.size()), row.productUrl(), row.sizes(), row.colors(), row.description(),
            row.category(), GenderClassifier.classify(List.of(), row.productUrl(), row.name(),
                row.description(), row.category()));
    }

    /**
     * URL → true (an image), false (not an image), null (not checked: out of time). URLs the
     * brand's CSV cards already store count as images without a request.
     */
    private Map<String, Boolean> checkPhotos(UUID brandId, List<ValidRow> rows) {
        Set<String> known = products.csvPhotoUrls(brandId);
        Set<String> urls = new LinkedHashSet<>();
        rows.forEach(row -> row.photos().forEach(photo -> urls.add(photo.url())));
        Map<String, Boolean> results = new HashMap<>();
        Map<String, Future<Boolean>> pending = new HashMap<>();
        Semaphore slots = new Semaphore(PARALLEL_PHOTO_CHECKS);
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (String url : urls) {
                if (known.contains(url)) {
                    results.put(url, true);
                    continue;
                }
                pending.put(url, executor.submit(() -> {
                    slots.acquire();
                    try {
                        return photoCheck.isImage(url);
                    } finally {
                        slots.release();
                    }
                }));
            }
            long deadline = System.nanoTime() + photoBudget.toNanos();
            for (Map.Entry<String, Future<Boolean>> entry : pending.entrySet()) {
                long left = Math.max(deadline - System.nanoTime(), 0);
                try {
                    results.put(entry.getKey(), entry.getValue().get(left, TimeUnit.NANOSECONDS));
                } catch (TimeoutException e) {
                    entry.getValue().cancel(true);
                    results.put(entry.getKey(), null);
                } catch (ExecutionException e) {
                    results.put(entry.getKey(), false);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    results.put(entry.getKey(), null);
                }
            }
            executor.shutdownNow();
        }
        return results;
    }

    private static ApiException invalid(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, ErrorCode.CSV_INVALID, message);
    }
}
