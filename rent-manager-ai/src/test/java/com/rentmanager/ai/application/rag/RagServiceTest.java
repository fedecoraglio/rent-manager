package com.rentmanager.ai.application.rag;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.rentmanager.ai.domain.document.RetrievedDocumentChunk;
import com.rentmanager.ai.port.out.DocumentRetriever;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;

class RagServiceTest {

  private static final String QUESTION = "¿Qué preaviso exige el contrato y qué tengo que pintar?";

  private static final RetrievedDocumentChunk NOTICE =
      new RetrievedDocumentChunk(
          "Debe dar aviso con 45 días de anticipación.",
          "A",
          "1",
          "2",
          "RENT_CONTRACT",
          "contrato.docx",
          null,
          "Cláusula 8");

  private static final RetrievedDocumentChunk PAINT =
      new RetrievedDocumentChunk(
          "Debe entregar las paredes interiores pintadas.",
          "A",
          "1",
          "2",
          "RENT_CONTRACT",
          "contrato.docx",
          3,
          null);

  private final DocumentRetriever retriever = mock(DocumentRetriever.class);
  private final ChatClient client = mock(ChatClient.class);
  private final ChatClient.ChatClientRequestSpec request =
      mock(ChatClient.ChatClientRequestSpec.class);
  private final ChatClient.CallResponseSpec response = mock(ChatClient.CallResponseSpec.class);
  private final RagService service = new RagService(retriever, client);

  @Test
  void returnsTheAnswerWithVerifiedQuotesAndServerSideLocations() {
    when(retriever.retrieve("1", "2", QUESTION)).thenReturn(List.of(NOTICE, PAINT));
    reply(
        """
            ANSWER: El preaviso es de 45 días y hay que pintar las paredes interiores.
            SOURCE 1: Debe dar aviso con 45 días de anticipación.
            SOURCE 2: Debe entregar las paredes interiores pintadas.
            """);
    assertThat(service.ask("1", "2", QUESTION))
        .contains("El preaviso es de 45 días")
        .contains("contrato.docx, Cláusula 8: «Debe dar aviso con 45 días de anticipación.»")
        .contains("contrato.docx, pág. 3: «Debe entregar las paredes interiores pintadas.»");
  }

  @Test
  void filtersOutOtherContractsPropertiesAndAnnexesBeforeCallingTheModel() {
    final var annex =
        new RetrievedDocumentChunk(
            "No se requiere aviso.", "AN", "1", "2", "ANNEX", "anexo.pdf", 1, null);
    final var other =
        new RetrievedDocumentChunk(
            "El preaviso es de 15 días.", "B", "1", "3", "RENT_CONTRACT", "otro.docx", null, null);
    final var foreign =
        new RetrievedDocumentChunk(
            "Propiedad distinta.", "C", "8", "2", "RENT_CONTRACT", "ajeno.pdf", 1, null);
    when(retriever.retrieve("1", "2", QUESTION)).thenReturn(List.of(annex, other, foreign));
    assertThat(service.ask("1", "2", QUESTION)).isEqualTo(GroundedContractAnswer.NO_EVIDENCE);
    verifyNoInteractions(client);
  }

  @Test
  void refusesAQuoteThatWasNotPresentEvenWhenTheModelCitesAnExistingExcerpt() {
    when(retriever.retrieve("1", "2", QUESTION)).thenReturn(List.of(NOTICE));
    reply(
        """
            ANSWER: Hay que avisar con 15 días.
            SOURCE 1: Debe dar aviso con 15 días de anticipación.
            """);
    assertThat(service.ask("1", "2", QUESTION)).isEqualTo(GroundedContractAnswer.NO_EVIDENCE);
  }

  @Test
  void rejectsAnInventedNumberEvenIfTheQuoteIsReal() {
    final var evidence = List.of(new GroundedContractAnswer.Excerpt(NOTICE, NOTICE.text()));
    assertThat(
            GroundedContractAnswer.render(
                "ANSWER: El preaviso es de 15 días.\nSOURCE 1: Debe dar aviso con 45 días de anticipación.",
                evidence))
        .isEqualTo(GroundedContractAnswer.NO_EVIDENCE);
  }

  private void reply(final String completion) {
    when(client.prompt()).thenReturn(request);
    when(request.system(anyString())).thenReturn(request);
    when(request.user(anyString())).thenReturn(request);
    when(request.call()).thenReturn(response);
    when(response.content()).thenReturn(completion);
  }

  @Test
  void rejectsInvalidSourcesAndAnUnsupportedAnswer() {
    final var evidence = List.of(new GroundedContractAnswer.Excerpt(NOTICE, NOTICE.text()));
    assertThat(GroundedContractAnswer.render("NOT_FOUND", evidence))
        .isEqualTo(GroundedContractAnswer.NO_EVIDENCE);
    assertThat(GroundedContractAnswer.render("ANSWER: Hay que pintar.", evidence))
        .isEqualTo(GroundedContractAnswer.NO_EVIDENCE);
    assertThat(
            GroundedContractAnswer.render(
                "ANSWER: 45 días.\nSOURCE 2: Debe dar aviso con 45 días de anticipación.",
                evidence))
        .isEqualTo(GroundedContractAnswer.NO_EVIDENCE);
  }
}
