package com.rentmanager.ai.adapter.out.persistence.postgres;

import com.rentmanager.ai.domain.document.DocumentType;
import com.rentmanager.ai.domain.document.RetrievedDocumentChunk;
import com.rentmanager.ai.port.out.DocumentRetriever;
import java.text.Normalizer;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.ai.document.Document;
import org.springframework.ai.vectorstore.SearchRequest;
import org.springframework.ai.vectorstore.VectorStore;
import org.springframework.ai.vectorstore.filter.FilterExpressionBuilder;
import org.springframework.stereotype.Component;

@Component
public final class PgVectorDocumentRetriever implements DocumentRetriever {

  private static final int CONTRACT_TOP_K = 14;

  private final VectorStore vectorStore;

  public PgVectorDocumentRetriever(final VectorStore vectorStore) {
    this.vectorStore = vectorStore;
  }

  @Override
  public List<RetrievedDocumentChunk> retrieve(
      final String propertyId, final String contractId, final String question) {

    final FilterExpressionBuilder filters = new FilterExpressionBuilder();

    final var filter =
        filters
            .and(
                filters.and(
                    filters.eq("propertyId", propertyId), filters.eq("contractId", contractId)),
                filters.eq("documentType", DocumentType.RENT_CONTRACT.name()))
            .build();

    final String retrievalQuery = buildRetrievalQuery(question);

    return vectorStore
        .similaritySearch(
            SearchRequest.builder()
                .query(retrievalQuery)
                .topK(CONTRACT_TOP_K)
                .filterExpression(filter)
                .build())
        .stream()
        .map(this::map)
        .toList();
  }

  static String buildRetrievalQuery(final String question) {
    final String normalized =
        Normalizer.normalize(question.toLowerCase(Locale.ROOT), Normalizer.Form.NFD)
            .replaceAll("\\p{M}+", "");
    final var terms = new LinkedHashSet<String>();
    if (normalized.matches("(?s).*(rescind|rescisi|anticipad|preaviso|avisar|penalidad).*")) {
      terms.add("rescisión anticipada, resolución, preaviso, notificación, indemnización");
    }
    if (normalized.matches("(?s).*(pint|devol|restitu|llaves|entreg|desocup).*")) {
      terms.add("restitución del inmueble, estado de entrega, pintura, llaves");
    }
    if (normalized.matches("(?s).*(mejora|arreglo|repar|modifica|refaccion).*")) {
      terms.add("mejoras, obras, reparaciones, modificaciones, autorización");
    }
    return terms.isEmpty() ? question : question + "\n" + String.join("; ", terms);
  }

  private RetrievedDocumentChunk map(final Document document) {
    final var metadata = document.getMetadata();

    return new RetrievedDocumentChunk(
        document.getText(),
        value(metadata, "documentId"),
        value(metadata, "propertyId"),
        value(metadata, "contractId"),
        value(metadata, "documentType"),
        value(metadata, "filename"),
        integerValue(metadata),
        value(metadata, "section"));
  }

  private String value(final Map<String, Object> metadata, final String key) {
    final Object value = metadata.get(key);
    return value != null ? value.toString() : null;
  }

  private Integer integerValue(final Map<String, Object> metadata) {
    final Object value = metadata.get("page");

    if (value == null) {
      return null;
    }

    if (value instanceof Number number) {
      return number.intValue();
    }

    return Integer.valueOf(value.toString());
  }
}
