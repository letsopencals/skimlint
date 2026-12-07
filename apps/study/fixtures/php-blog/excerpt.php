    public function excerpt(int $length = 160): string
    {
        $text = trim(preg_replace('/\s+/', ' ', strip_tags($this->body)));

        if (mb_strlen($text) <= $length) {
            return $text;
        }

        $cut = mb_substr($text, 0, $length);
        $lastSpace = mb_strrpos($cut, ' ');

        return rtrim(mb_substr($cut, 0, $lastSpace ?: $length), ' .,;:') . '…';
    }
