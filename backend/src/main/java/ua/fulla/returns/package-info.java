/**
 * Returns and exchanges of delivered brand orders (ADR-0034): the buyer's requests
 * ({@code /api/returns}), the brand's handling and its return-shipping rule
 * ({@code /api/cabinet/returns}), the administrator's disputes ({@code /api/admin/returns}), the
 * refund through the brand's LiqPay (payments.PaymentService) and the deadlines job.
 */
package ua.fulla.returns;
