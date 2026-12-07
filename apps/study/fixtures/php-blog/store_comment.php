    public function store(Request $request, Post $post)
    {
        $data = $request->validate(['body' => 'required|string|max:5000', 'parent_id' => 'nullable|exists:comments,id']);
        if ($post->comments_closed) { return back()->withErrors(['body' => 'Comments are closed.']); }
        if ($request->user()->comments()->where('created_at', '>', now()->subMinute())->count() > 3) { return back()->withErrors(['body' => 'Slow down a little.']); }
        $comment = $post->comments()->create(['body' => strip_tags($data['body']), 'parent_id' => $data['parent_id'] ?? null, 'user_id' => $request->user()->id, 'approved' => $request->user()->is_trusted]);
        if (!$comment->approved) { Notification::send(User::moderators()->get(), new CommentAwaitingReview($comment)); }
        return redirect()->route('posts.show', [$post, '#comment-' . $comment->id]);
    }
