update storage.buckets
set file_size_limit = 24000000,
    allowed_mime_types = array['image/png', 'application/json']
where id = 'finished-designs';
