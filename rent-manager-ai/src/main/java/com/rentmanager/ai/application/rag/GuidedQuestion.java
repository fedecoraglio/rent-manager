package com.rentmanager.ai.application.rag;

import java.util.List;

record GuidedQuestion(String query, List<String> fields, String instructions) {
  static boolean supports(final String id) {
    return "expiration".equals(id) || "late_payment".equals(id) || "handover".equals(id);
  }

  static GuidedQuestion find(final String id) {
    return switch (id) {
      case "expiration" ->
          new GuidedQuestion(
              "¿Cuándo vence esta locación? Término, plazo, fecha de finalización, notificación al vencimiento.",
              List.of("endDate", "notice"),
              """
              endDate: actual end date of this agreement, not the start date or any prior tenancy.
              notice: notice requirement (or lack thereof) at the scheduled expiration.
              """);
      case "late_payment" ->
          new GuidedQuestion(
              "¿Qué pasa si se paga el alquiler fuera de término? Período de pago, mora, punitorios, base y fecha de devengamiento.",
              List.of("paymentWindow", "penaltyRate", "penaltyStart", "penaltyBasis"),
              """
              paymentWindow: contractual window for paying the monthly rent on time.
              penaltyRate: interest rate and frequency for late rent, not late return.
              penaltyStart: date or triggering event from which interest is counted if rent is late.
              penaltyBasis: amount to which late-rent interest is applied.
              """);
      case "handover" ->
          new GuidedQuestion(
              "¿Cómo se entrega y restituye el inmueble al vencimiento? Desocupación, estado, pintura, llaves, libre deuda, aviso e inspección.",
              List.of("vacancy", "condition", "painting", "keys", "clearance", "handoverNotice"),
              """
              vacancy: obligation to vacate and remove belongings.
              condition: condition to return the property, preserving any evidenced wear exception.
              painting: contractual obligation or scope of painting when returning the property.
              keys: key return arrangements at expiration.
              clearance: evidence of paid services or clearance due on handover.
              handoverNotice: notice and inspection arrangements for handover at expiration.
              """);
      default -> throw new IllegalArgumentException("Unknown guided contract question");
    };
  }
}
