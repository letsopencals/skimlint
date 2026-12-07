    public function archive(Request $request)
    {
        $posts = Post::published()->orderByDesc('published_at')->get();
        $years = [];
        foreach ($posts as $post) {
            $year = $post->published_at->year;
            $month = $post->published_at->format('F');
            if (!isset($years[$year])) {
                $years[$year] = [];
            }
            if (!isset($years[$year][$month])) {
                $years[$year][$month] = [];
            }
            if ($request->has('tag')) {
                if ($post->tags->contains('slug', $request->get('tag'))) {
                    $years[$year][$month][] = $post;
                }
            } else {
                $years[$year][$month][] = $post;
            }
        }
        return view('posts.archive', ['years' => $years]);
    }
