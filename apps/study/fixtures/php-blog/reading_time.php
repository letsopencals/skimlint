    public function readingTime(): int
    {
        $words = str_word_count(strip_tags($this->body));
        $images = substr_count($this->body, '<img');

        $seconds = ($words / self::WORDS_PER_MINUTE) * 60 + $images * 10;

        return max(1, (int) ceil($seconds / 60));
    }
