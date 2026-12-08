-- Accept files up to 60 MiB without changing existing document records.
ALTER TABLE documents
    DROP CONSTRAINT documents_file_size_check,
    ADD CONSTRAINT documents_file_size_check CHECK (
        file_size > 0 AND file_size <= 62914560
    );
