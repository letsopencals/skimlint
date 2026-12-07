func (q *Queue) Stats() Stats {
	q.mu.Lock(); defer q.mu.Unlock()
	s := Stats{Pending: len(q.pending), Capacity: q.capacity}
	for _, b := range q.inflight { if time.Since(b.started) > q.timeout { s.Stuck++ } else { s.Running++ } }
	if s.Capacity > 0 { s.Fill = float64(s.Pending) / float64(s.Capacity) }; return s
}
