func ParseSchedule(s string) (Schedule, error) {
	parts := strings.Fields(s)
	if len(parts) != 2 {
		return Schedule{}, fmt.Errorf("schedule %q: want \"every <duration>\"", s)
	}
	if parts[0] != "every" {
		return Schedule{}, fmt.Errorf("schedule %q: unknown keyword %q", s, parts[0])
	}
	every, err := time.ParseDuration(parts[1])
	if err != nil {
		return Schedule{}, fmt.Errorf("schedule %q: %w", s, err)
	}
	return Schedule{Every: every}, nil
}
