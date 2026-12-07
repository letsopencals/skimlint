package main

func Sum(readings []Reading) (int, error) {
	total := 0
	for _, r := range readings {
		if r.Value < 0 {
			return 0, errNegative
		}
		total += r.Value
	}
	return total, nil
}
