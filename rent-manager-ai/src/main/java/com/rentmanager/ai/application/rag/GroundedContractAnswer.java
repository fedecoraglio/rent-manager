package com.rentmanager.ai.application.rag;

import com.rentmanager.ai.domain.document.RetrievedDocumentChunk;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.regex.Pattern;

final class GroundedContractAnswer {

  static final String NO_EVIDENCE =
      "No encontré respaldo suficiente en el contrato para responder esa pregunta.";

  private static final Pattern WHITESPACE =
      Pattern.compile("\\s+", Pattern.UNICODE_CHARACTER_CLASS);
  private static final Pattern CITATION = Pattern.compile("SOURCE ([1-9][0-9]?): (.+)");
  private static final Pattern NUMBERS = Pattern.compile("[0-9]+(?:[.,:/-][0-9]+)*");
  private static final int MAX_QUOTE_CHARS = 450;
  private static final int MAX_CITATIONS = 3;

  record Excerpt(RetrievedDocumentChunk chunk, String text) {}

  private GroundedContractAnswer() {}

  static String render(final String completion, final List<Excerpt> excerpts) {
    if (completion == null) {
      return NO_EVIDENCE;
    }

    final List<String> lines =
        completion.strip().lines().map(String::strip).filter(line -> !line.isEmpty()).toList();
    if (lines.size() < 2
        || lines.size() > MAX_CITATIONS + 1
        || !lines.getFirst().startsWith("ANSWER: ")) {
      return NO_EVIDENCE;
    }
    final String answer = lines.getFirst().substring("ANSWER: ".length()).strip();
    if (answer.isEmpty()) {
      return NO_EVIDENCE;
    }

    final var citations = new LinkedHashSet<String>();
    final var citedNumbers = new LinkedHashSet<String>();
    for (final String line : lines.subList(1, lines.size())) {
      final var match = CITATION.matcher(line);
      if (!match.matches()) {
        return NO_EVIDENCE;
      }
      final int number = Integer.parseInt(match.group(1));
      if (number > excerpts.size()) {
        return NO_EVIDENCE;
      }

      final String quote = normalize(match.group(2));
      final Excerpt excerpt = excerpts.get(number - 1);
      if (quote.length() < 12
          || quote.length() > MAX_QUOTE_CHARS
          || !excerpt.text().contains(quote)) {
        return NO_EVIDENCE;
      }
      NUMBERS
          .matcher(quote)
          .results()
          .forEach(matchResult -> citedNumbers.add(matchResult.group()));
      citations.add("- " + source(excerpt.chunk()) + ": «" + quote + "»");
    }

    if (NUMBERS
        .matcher(answer)
        .results()
        .anyMatch(number -> !citedNumbers.contains(number.group()))) {
      return NO_EVIDENCE;
    }

    return answer + "\n\nDel contrato:\n" + String.join("\n", citations);
  }

  static String normalize(final String text) {
    return WHITESPACE.matcher(text).replaceAll(" ").strip();
  }

  private static String source(final RetrievedDocumentChunk chunk) {
    final var label =
        new StringBuilder(
            chunk.filename() == null || chunk.filename().isBlank()
                ? "Contrato"
                : normalize(chunk.filename()));
    if (chunk.section() != null && !chunk.section().isBlank()) {
      label.append(", ").append(normalize(chunk.section()));
    }
    if (chunk.page() != null) {
      label.append(", pág. ").append(chunk.page());
    }
    return label.toString();
  }
}
