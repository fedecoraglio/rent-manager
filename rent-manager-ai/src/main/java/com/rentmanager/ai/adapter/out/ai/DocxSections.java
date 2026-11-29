package com.rentmanager.ai.adapter.out.ai;

import com.rentmanager.ai.domain.document.DocumentException;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.apache.poi.xwpf.usermodel.IBodyElement;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFTable;
import org.springframework.ai.document.Document;
import org.springframework.http.HttpStatus;

final class DocxSections {
  private static final Pattern CLAUSE_LABEL =
      Pattern.compile("^(\\p{Lu}[\\p{Lu}\\p{M}\\d .ºª()–-]{2,79})\\s*:");

  private DocxSections() {}

  static List<Document> read(final byte[] content) {
    try (final var docx = new XWPFDocument(new ByteArrayInputStream(content))) {
      if (!"application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
          .equals(docx.getPackagePart().getContentType())) {
        throw DocumentException.invalid("Upload a standard DOCX document.");
      }
      return extract(docx);
    } catch (final DocumentException exception) {
      throw exception;
    } catch (final IOException | RuntimeException exception) {
      throw new DocumentException(
          HttpStatus.BAD_REQUEST, "Upload a valid, unencrypted DOCX document.", exception);
    }
  }

  private static List<Document> extract(final XWPFDocument docx) {
    final List<Document> sections = new ArrayList<>();
    final List<String> blocks = new ArrayList<>();
    String heading = null;
    for (final IBodyElement element : docx.getBodyElements()) {
      final String text = textOf(element).strip();
      if (text.isBlank()) {
        continue;
      }
      if (element instanceof XWPFParagraph paragraph) {
        final String nextHeading = headingOf(docx, paragraph, text);
        if (nextHeading != null) {
          addSection(sections, blocks, heading);
          blocks.clear();
          heading = nextHeading;
        }
      }
      blocks.add(text);
    }
    addSection(sections, blocks, heading);
    return sections;
  }

  private static String headingOf(
      final XWPFDocument docx, final XWPFParagraph paragraph, final String text) {
    final String styleId = paragraph.getStyleID();
    if (styleId != null) {
      final var styles = docx.getStyles();
      final var style = styles == null ? null : styles.getStyle(styleId);
      if (isHeadingStyle(styleId) || (style != null && isHeadingStyle(style.getName()))) {
        return text;
      }
    }
    final var label = CLAUSE_LABEL.matcher(text);
    return label.find() ? label.group(1).strip() : null;
  }

  private static boolean isHeadingStyle(final String style) {
    if (style == null) {
      return false;
    }
    final String normalized = style.toLowerCase(Locale.ROOT);
    return normalized.matches("(heading|t[ií]tulo)\\s*[1-9]");
  }

  private static String textOf(final IBodyElement element) {
    if (element instanceof XWPFParagraph paragraph) {
      return paragraph.getText();
    }
    if (element instanceof XWPFTable table) {
      return table.getRows().stream()
          .map(
              row ->
                  row.getTableCells().stream()
                      .map(cell -> cell.getTextRecursively().strip())
                      .filter(text -> !text.isBlank())
                      .collect(Collectors.joining(" | ")))
          .filter(row -> !row.isBlank())
          .collect(Collectors.joining("\n"));
    }
    return "";
  }

  private static void addSection(
      final List<Document> sections, final List<String> blocks, final String heading) {
    if (!blocks.isEmpty()) {
      sections.add(
          new Document(
              String.join("\n\n", blocks),
              heading == null ? Map.of() : Map.of("section", heading)));
    }
  }
}
