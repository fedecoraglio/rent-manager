package com.rentmanager.ai.adapter.out.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.rentmanager.ai.domain.document.DocumentException;
import com.rentmanager.ai.domain.document.DocumentFormat;
import com.rentmanager.ai.domain.document.DocumentMetadata;
import com.rentmanager.ai.domain.document.DocumentType;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.time.Instant;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class DocumentChunkerTest {
  private final DocumentChunker chunker = new DocumentChunker();
  private final DocumentMetadata metadata =
      new DocumentMetadata(
          "12_34_RENT_CONTRACT",
          "12",
          "34",
          DocumentType.RENT_CONTRACT,
          "contract.docx",
          "version.docx",
          "path/version.docx",
          DocumentFormat.DOCX.contentType(),
          1,
          Instant.EPOCH,
          Instant.EPOCH);

  @Test
  void docxChunksPreserveClauseBoundariesAndTableText() throws IOException {
    try (final var docx = new XWPFDocument()) {
      docx.createParagraph().createRun().setText("PRIMERA: El contrato dura doce meses.");
      final var heading = docx.createParagraph();
      heading.setStyle("Heading1");
      heading.createRun().setText("Forma de pago");
      final var table = docx.createTable(1, 2);
      table.getRow(0).getCell(0).setText("Alquiler mensual");
      table.getRow(0).getCell(1).setText("500.000 pesos");

      final var chunks = chunker.chunks(metadata, serialize(docx));

      assertThat(chunks).hasSize(2);
      assertThat(chunks.get(0).getText()).contains("doce meses").doesNotContain("Alquiler mensual");
      assertThat(chunks.get(1).getText())
          .contains("Forma de pago", "Alquiler mensual | 500.000 pesos");
      assertThat(chunks.get(1).getMetadata())
          .containsEntry("section", "Forma de pago")
          .containsEntry("filename", "contract.docx")
          .containsEntry("documentId", "12_34_RENT_CONTRACT")
          .containsEntry("propertyId", "12")
          .containsEntry("contractId", "34")
          .doesNotContainKey("page");
    }
  }

  @Test
  void invalidDocxIsRejected() {
    final var exception =
        assertThrows(DocumentException.class, () -> chunker.chunks(metadata, new byte[] {1, 2, 3}));

    assertThat(exception.status()).isEqualTo(HttpStatus.BAD_REQUEST);
  }

  @Test
  void docxWithoutReadableTextIsRejected() throws IOException {
    try (final var docx = new XWPFDocument()) {
      final byte[] content = serialize(docx);
      final var exception =
          assertThrows(DocumentException.class, () -> chunker.chunks(metadata, content));

      assertThat(exception.status()).isEqualTo(HttpStatus.UNPROCESSABLE_CONTENT);
    }
  }

  private static byte[] serialize(final XWPFDocument docx) throws IOException {
    try (final var output = new ByteArrayOutputStream()) {
      docx.write(output);
      return output.toByteArray();
    }
  }
}
