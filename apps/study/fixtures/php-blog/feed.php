    public function feed(): Response
    {
        $posts = Post::published()
            ->with('author')
            ->latest('published_at')
            ->take(20)
            ->get();

        $xml = view('feed.atom', [
            'posts' => $posts,
            'updated' => $posts->first()?->published_at ?? now(),
        ])->render();

        return response($xml, 200, ['Content-Type' => 'application/atom+xml']);
    }
