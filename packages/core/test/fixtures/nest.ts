import { Controller, Get, Param, Query } from '@nestjs/common';

@Controller('stations')
export class StationsController {
  constructor(private readonly stations: StationsService) {}

  @Get(':code')
  async findOne(@Param('code') code: string): Promise<StationView> {
    const station = await this.stations.byCode(code);
    if (!station) {
      throw new NotFoundException(`Station ${code} is unknown`);
    }
    return toView(station);
  }

  @Get()
  async nearby(@Query('km') km = 5): Promise<StationView[]> {
    const all = await this.stations.within(km);
    return all
      .filter((s) => s.open)
      .map(toView)
      .slice(0, 20);
  }
}

export const crowdLabel = (n: number, peak: boolean, late: boolean): string =>
  n > 200
    ? peak
      ? 'Packed (peak)'
      : 'Busy'
    : late
      ? 'Quiet (late)'
      : 'Quiet';
