    public function publish(Post $post, User $editor): Post
    {
        $this->authorize('publish', $post);

        if ($post->isPublished()) {
            return $post;
        }

        $post->published_at = now();
        $post->editor()->associate($editor);
        $post->save();

        event(new PostPublished($post));

        return $post;
    }
