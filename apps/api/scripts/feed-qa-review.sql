-- Trusted QA operator only. No review or refund endpoint.
CREATE FUNCTION feed_qa.review(item uuid, asset text, decision text)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE p feed_qa.posts;
BEGIN
 SELECT * INTO STRICT p FROM feed_qa.posts WHERE id=item FOR UPDATE;
 IF decision IS NULL OR decision NOT IN ('safe','nudity','sexual','exploitation','other')
 THEN RAISE EXCEPTION 'Invalid verdict'; END IF;
 IF asset='full' AND p.full_review='pending' THEN
   p.full_review := CASE WHEN decision='safe' THEN 'safe' ELSE 'rejected' END;
 ELSIF asset='teaser' AND p.teaser IS NOT NULL AND p.teaser_review='pending' THEN
   p.teaser_review := CASE WHEN decision='safe' THEN 'safe' ELSE 'rejected' END;
 ELSE RAISE EXCEPTION 'Invalid review'; END IF;
 UPDATE feed_qa.posts SET full_review=p.full_review, teaser_review=p.teaser_review,
 published=CASE WHEN p.full_review='safe' AND (p.teaser IS NULL OR p.teaser_review='safe')
 THEN now() END WHERE id=item;
END $$;
REVOKE EXECUTE ON FUNCTION feed_qa.review(uuid,text,text), feed_qa.refund(uuid,uuid) FROM PUBLIC;
