export interface RadarCriticalAlert {
  level: "critical" | "warning" | "ok";
  title: string;
  detail: string;
}

export interface DestinationWeatherReport {
  query: string;
  resolvedName: string;
  country: string;
  timezone: string;
  temperatureC: number | null;
  feelsLikeC: number | null;
  minTempC: number | null;
  maxTempC: number | null;
  conditionLabel: string;
  windSpeedKmh: number | null;
  windGustsKmh: number | null;
  visibilityKm: number | null;
  precipChancePct: number | null;
  alerts: RadarCriticalAlert[];
  updatedAtIso: string;
}

// Helpful city aliases for regional travel names so geocoding hits the main airport/hub
const DESTINATION_GEO_ALIASES: Record<string, string> = {
  "sri lanka": "Colombo",
  andaman: "Port Blair",
  kashmir: "Srinagar",
  ladakh: "Leh",
  kerala: "Kochi",
  rajasthan: "Jaipur",
  goa: "Panaji",
  himachal: "Shimla",
  "himachal pradesh": "Shimla",
  uttarakhand: "Dehradun",
  sikkim: "Gangtok",
  meghalaya: "Shillong",
  topslip: "Pollachi",
  bali: "Denpasar",
  maldives: "Male",
  vietnam: "Hanoi",
  thailand: "Bangkok",
  bhutan: "Paro",
  nepal: "Kathmandu",
};

function describeWmoCode(code: number): string {
  if (code === 0) return "Clear sky";
  if (code === 1 || code === 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog / Mist";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code >= 85 && code <= 86) return "Snow showers";
  if (code >= 95) return "Thunderstorm";
  return "Variable weather";
}

function buildCriticalAlerts(params: {
  weatherCode: number;
  windSpeedKmh: number | null;
  windGustsKmh: number | null;
  visibilityMeters: number | null;
  precipChancePct: number | null;
  temperatureC: number | null;
}): RadarCriticalAlert[] {
  const alerts: RadarCriticalAlert[] = [];

  if (
    params.weatherCode === 45 ||
    params.weatherCode === 48 ||
    (params.visibilityMeters !== null && params.visibilityMeters < 2500)
  ) {
    alerts.push({
      level: "critical",
      title: "Dense Fog / Low Visibility — Flight Delay Risk",
      detail:
        params.visibilityMeters !== null
          ? `Visibility ~${(params.visibilityMeters / 1000).toFixed(1)} km. Check airport departures & early morning transfers.`
          : "Fog reported. Monitor flight schedules & highway visibility.",
    });
  }

  if (params.weatherCode >= 95 || params.weatherCode === 65 || params.weatherCode === 82) {
    alerts.push({
      level: "critical",
      title: "Storm / Heavy Rain — Flight & Transfer Disruption Risk",
      detail: "Severe precipitation active. Confirm flight status, ferry timings, and road conditions.",
    });
  } else if (params.precipChancePct !== null && params.precipChancePct >= 65) {
    alerts.push({
      level: "warning",
      title: `High Rain Probability (${params.precipChancePct}%)`,
      detail: "Possible outdoor/sightseeing delays or slippery hill/island routes.",
    });
  }

  if (
    (params.windGustsKmh !== null && params.windGustsKmh >= 45) ||
    (params.windSpeedKmh !== null && params.windSpeedKmh >= 35)
  ) {
    alerts.push({
      level: "warning",
      title: "High Wind / Marine Advisory",
      detail: `Wind gusts up to ${Math.round(params.windGustsKmh ?? params.windSpeedKmh ?? 0)} km/h. Verify ferry/boat crossings & flight turbulence.`,
    });
  }

  if (params.temperatureC !== null && params.temperatureC >= 39) {
    alerts.push({
      level: "warning",
      title: `Extreme Heat (${Math.round(params.temperatureC)}°C)`,
      detail: "Schedule outdoor sightseeing early morning/evening and confirm AC vehicle readiness.",
    });
  } else if (params.temperatureC !== null && params.temperatureC <= 2) {
    alerts.push({
      level: "warning",
      title: `Sub-Zero / Cold Advisory (${Math.round(params.temperatureC)}°C)`,
      detail: "Check mountain pass closures, snow chains, and hotel heating.",
    });
  }

  if (alerts.length === 0) {
    alerts.push({
      level: "ok",
      title: "Normal Operations — No Weather Disruptions",
      detail: "Clear visibility and normal flight/road conditions expected.",
    });
  }

  return alerts;
}

export async function fetchDestinationWeather(query: string): Promise<DestinationWeatherReport | null> {
  const clean = query.trim();
  if (!clean) return null;

  const lookupTerm = DESTINATION_GEO_ALIASES[clean.toLowerCase()] || clean;

  try {
    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        lookupTerm
      )}&count=1&language=en&format=json`,
      { signal: AbortSignal.timeout(4500), cache: "no-store" }
    );
    if (!geoRes.ok) return null;
    const geoData = (await geoRes.json()) as {
      results?: Array<{
        name: string;
        country?: string;
        latitude: number;
        longitude: number;
        timezone?: string;
      }>;
    };
    const place = geoData.results?.[0];
    if (!place) return null;

    const forecastRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,visibility&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2`,
      { signal: AbortSignal.timeout(4500), cache: "no-store" }
    );
    if (!forecastRes.ok) return null;
    const fData = (await forecastRes.json()) as {
      timezone?: string;
      current?: {
        temperature_2m?: number;
        apparent_temperature?: number;
        weather_code?: number;
        wind_speed_10m?: number;
        wind_gusts_10m?: number;
        visibility?: number;
      };
      daily?: {
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_probability_max?: number[];
      };
    };

    const cur = fData.current || {};
    const daily = fData.daily || {};
    const weatherCode = Number(cur.weather_code ?? 0);
    const windSpeedKmh = typeof cur.wind_speed_10m === "number" ? cur.wind_speed_10m : null;
    const windGustsKmh = typeof cur.wind_gusts_10m === "number" ? cur.wind_gusts_10m : null;
    const visibilityMeters = typeof cur.visibility === "number" ? cur.visibility : null;
    const precipChancePct =
      typeof daily.precipitation_probability_max?.[0] === "number"
        ? daily.precipitation_probability_max[0]
        : null;
    const temperatureC = typeof cur.temperature_2m === "number" ? cur.temperature_2m : null;

    return {
      query: clean,
      resolvedName: place.name,
      country: place.country || "",
      timezone: fData.timezone || place.timezone || "Asia/Kolkata",
      temperatureC,
      feelsLikeC: typeof cur.apparent_temperature === "number" ? cur.apparent_temperature : null,
      minTempC: typeof daily.temperature_2m_min?.[0] === "number" ? daily.temperature_2m_min[0] : null,
      maxTempC: typeof daily.temperature_2m_max?.[0] === "number" ? daily.temperature_2m_max[0] : null,
      conditionLabel: describeWmoCode(weatherCode),
      windSpeedKmh,
      windGustsKmh,
      visibilityKm:
        visibilityMeters !== null ? Math.round((visibilityMeters / 1000) * 10) / 10 : null,
      precipChancePct,
      alerts: buildCriticalAlerts({
        weatherCode,
        windSpeedKmh,
        windGustsKmh,
        visibilityMeters,
        precipChancePct,
        temperatureC,
      }),
      updatedAtIso: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}
