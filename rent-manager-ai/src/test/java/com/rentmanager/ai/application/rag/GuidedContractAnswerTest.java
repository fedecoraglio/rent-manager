package com.rentmanager.ai.application.rag;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.rentmanager.ai.domain.document.RetrievedDocumentChunk;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class GuidedContractAnswerTest {
  private GroundedContractAnswer.Excerpt excerpt(final String text) {
    return new GroundedContractAnswer.Excerpt(
        new RetrievedDocumentChunk(
            text, "id", "1", "2", "RENT_CONTRACT", "sample.docx", null, "Término"),
        text);
  }

  @Test
  void separatesPayWindowFromPenaltyStart() {
    final String window = "Se puede pagar hasta el día 12.";
    final String penalty =
        "Si hay mora, el interés es 0,7 % diario desde el día 2, sobre el saldo.";
    final var response =
        GuidedContractAnswer.parse(
            "late_payment",
            GuidedQuestion.find("late_payment").fields(),
            """
            FIELD paymentWindow 1: hasta el día 12 | %s
            FIELD penaltyRate 2: 0,7 %% diario | %s
            FIELD penaltyStart 2: desde el día 2 | %s
            FIELD penaltyBasis 2: sobre el saldo | %s
            """
                .formatted(window, penalty, penalty, penalty),
            List.of(excerpt(window), excerpt(penalty)));
    assertEquals("answered", response.status());
    assertEquals("hasta el día 12", response.details().get("paymentWindow"));
    assertEquals("desde el día 2", response.details().get("penaltyStart"));
    assertEquals("sample.docx", response.sources().getFirst().filename());
  }

  @Test
  void omitsInventedValuesUnknownFieldsAndBadQuoteReferences() {
    final String source = "Al entregar, debe devolver las llaves.";
    final var response =
        GuidedContractAnswer.parse(
            "handover",
            GuidedQuestion.find("handover").fields(),
            """
            FIELD keys 1: devolver las llaves | %s
            FIELD painting 1: pintar todo | %s
            FIELD vacancy 2: devolver las llaves | %s
            FIELD penaltyRate 1: devolver las llaves | %s
            """
                .formatted(source, source, source, source),
            List.of(excerpt(source)));
    assertEquals("partial", response.status());
    assertEquals(Map.of("keys", "devolver las llaves"), response.details());
    assertEquals(1, response.sources().size());
  }

  @Test
  void returnsNotFoundWithNoEvidence() {
    final var response =
        GuidedContractAnswer.parse(
            "expiration", GuidedQuestion.find("expiration").fields(), "NOT_FOUND", List.of());
    assertEquals("not_found", response.status());
    assertTrue(response.details().isEmpty());
    assertTrue(response.sources().isEmpty());
  }
}
