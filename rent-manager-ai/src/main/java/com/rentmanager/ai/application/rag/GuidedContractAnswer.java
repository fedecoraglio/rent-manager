package com.rentmanager.ai.application.rag;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

public record GuidedContractAnswer(
    int schemaVersion,
    String questionId,
    String status,
    Map<String, String> details,
    List<Source> sources) {

  private static final Pattern FIELD =
      Pattern.compile("FIELD ([a-zA-Z]+) ([1-9][0-9]?): (.+?) \\| (.+)");

  public record Source(String field, String filename, String clause, Integer page, String quote) {}

  static GuidedContractAnswer parse(
      final String id,
      final List<String> fields,
      final String completion,
      final List<GroundedContractAnswer.Excerpt> excerpts) {
    final Map<String, String> details = new LinkedHashMap<>();
    final List<Source> sources = new ArrayList<>();
    if (completion != null && completion.length() <= 8_000) {
      for (final String line : completion.lines().toList()) {
        final var match = FIELD.matcher(line.strip());
        if (!match.matches()) {
          continue;
        }
        final String field = match.group(1);
        final int index = Integer.parseInt(match.group(2)) - 1;
        if (!fields.contains(field) || details.containsKey(field) || index >= excerpts.size()) {
          continue;
        }
        final var excerpt = excerpts.get(index);
        final String value = GroundedContractAnswer.normalize(match.group(3));
        final String quote = GroundedContractAnswer.normalize(match.group(4));
        if (value.isBlank()
            || value.length() > 350
            || quote.length() < 12
            || quote.length() > 450
            || !quote.contains(value)
            || !excerpt.text().contains(quote)) {
          continue;
        }
        details.put(field, value);
        final var chunk = excerpt.chunk();
        sources.add(new Source(field, chunk.filename(), chunk.section(), chunk.page(), quote));
      }
    }
    final String status =
        details.isEmpty() ? "not_found" : details.size() == fields.size() ? "answered" : "partial";
    return new GuidedContractAnswer(1, id, status, details, sources);
  }
}
