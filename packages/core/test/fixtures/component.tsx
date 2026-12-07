export function WeatherBadge({ city, unit }: Props) {
  const [temp, setTemp] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    fetchTemp(city, unit).then((t) => alive && setTemp(t));
  }, [city, unit]);

  return (
    <span className="badge" title={city}>
      {temp === null ? '…' : `${Math.round(temp)}°`}
      <small>{unit}</small>
    </span>
  );
}
