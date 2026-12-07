<?php

namespace Garden\Planner;

use Garden\Models\Bed;

#[Service]
class PlantingPlanner
{
    private const MAX_ROWS = 12;

    public function __construct(private Calendar $calendar)
    {
    }

    /**
     * Beds that can be sown this week.
     */
    public function sowable(int $week): array
    {
        $beds = $this->calendar->bedsFor($week);

        return array_filter($beds, fn ($b) => $b->isFree());
    }

    public function summary(
        Bed $bed,
        bool $brief = false,
    ): string {
        if ($brief) {
            return $bed->name;
        }

        return $bed->name . ' (' . $bed->rows . ' rows)';
    }
}
