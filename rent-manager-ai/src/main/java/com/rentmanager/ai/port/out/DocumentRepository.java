package com.rentmanager.ai.port.out;

import com.rentmanager.ai.domain.document.DocumentMetadata;
import com.rentmanager.ai.domain.document.DocumentScope;
import java.util.List;
import java.util.Optional;

public interface DocumentRepository {
  void lockScope(DocumentScope scope);

  void insert(DocumentMetadata document);

  List<DocumentMetadata> list(DocumentScope scope);

  Optional<DocumentMetadata> find(DocumentScope scope, String id, boolean lock);

  void delete(DocumentScope scope, String id);
}
