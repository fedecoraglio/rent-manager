package com.rentmanager.ai.adapter.out.persistence.postgres;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.ai.vectorstore.SearchRequest;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.ai.vectorstore.filter.FilterExpressionBuilder;

class PgVectorDocumentRetrieverTest {

  @Test
  void keepsTheQuestionAndFiltersByPropertyContractAndMainDocument() {
    final var store = mock(VectorStore.class);
    when(store.similaritySearch(any(SearchRequest.class))).thenReturn(List.of());
    final String question = "¿Con cuánto preaviso puedo rescindir y cómo devuelvo las llaves?";
    new PgVectorDocumentRetriever(store).retrieve("11", "22", question);

    final var request = ArgumentCaptor.forClass(SearchRequest.class);
    verify(store).similaritySearch(request.capture());
    final var filter = new FilterExpressionBuilder();
    assertThat(request.getValue().getFilterExpression())
        .isEqualTo(
            filter
                .and(
                    filter.and(filter.eq("propertyId", "11"), filter.eq("contractId", "22")),
                    filter.eq("documentType", "RENT_CONTRACT"))
                .build());
    assertThat(request.getValue().getQuery())
        .startsWith(question)
        .contains("rescisión anticipada", "estado de entrega")
        .doesNotContain("vencimiento del contrato");
  }

  @Test
  void doesNotAddUnrelatedPhrasesToOtherQuestions() {
    final String question = "¿Cuál es el monto del depósito?";
    assertThat(PgVectorDocumentRetriever.buildRetrievalQuery(question)).isEqualTo(question);
  }
}
