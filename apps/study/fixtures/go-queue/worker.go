func (w *Worker) Run(ctx context.Context) error {
	for {
		select {
		case <-ctx.Done():
			return ctx.Err()
		case job, ok := <-w.jobs:
			if !ok {
				return nil
			}
			if err := w.handle(ctx, job); err != nil {
				if errors.Is(err, ErrRetry) {
					if job.Attempts < w.maxAttempts {
						job.Attempts++
						if err := w.queue.Enqueue(ctx, job); err != nil {
							w.log.Error("requeue failed", "job", job.ID, "err", err)
						}
					} else {
						w.log.Warn("giving up", "job", job.ID, "attempts", job.Attempts)
					}
				} else {
					w.log.Error("job failed", "job", job.ID, "err", err)
				}
			}
		}
	}
}
