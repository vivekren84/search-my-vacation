export interface RadarCriticalAlert {
  level: "critical" | "warning" | "ok";
  title: string;
  detail: string;
}

export interface RegionHubSnapshot {
  name: string;
  temperatureC: number | null;
  conditionLabel: string;
  precipChancePct: number | null;
  windGustsKmh: number | null;
  alertLevel: "critical" | "warning" | "ok";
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
  regionHubs?: RegionHubSnapshot[];
  updatedAtIso: string;
}

// Multi-hub country & circuit mapping so severe weather (cyclones, hill-country rain,
// mountain storms) anywhere in the trip region is surfaced before clients ask.
const COUNTRY_REGION_HUBS: Record<string, string[]> = {
  "sri lanka": ["Colombo", "Kandy", "Nuwara Eliya", "Galle", "Sigiriya"],
  vietnam: ["Hanoi", "Da Nang", "Ho Chi Minh City", "Phu Quoc"],
  thailand: ["Bangkok", "Phuket", "Chiang Mai", "Krabi"],
  bali: ["Denpasar", "Ubud", "Uluwatu"],
  indonesia: ["Jakarta", "Denpasar", "Ubud"],
  maldives: ["Male", "Addu City"],
  bhutan: ["Paro", "Thimphu", "Punakha"],
  nepal: ["Kathmandu", "Pokhara", "Chitwan"],
  japan: ["Tokyo", "Kyoto", "Osaka", "Sapporo"],
  switzerland: ["Zurich", "Interlaken", "Zermatt", "Lucerne"],
  dubai: ["Dubai", "Abu Dhabi"],
  uae: ["Dubai", "Abu Dhabi", "Ras Al Khaimah"],
  "united arab emirates": ["Dubai", "Abu Dhabi", "Ras Al Khaimah"],
  malaysia: ["Kuala Lumpur", "Langkawi", "Penang"],
  europe: ["Paris", "Zurich", "Rome", "London"],
  italy: ["Rome", "Florence", "Venice", "Milan"],
  france: ["Paris", "Nice", "Lyon"],
  kerala: ["Kochi", "Munnar", "Alleppey", "Thekkady"],
  himachal: ["Shimla", "Manali", "Dharamshala"],
  "himachal pradesh": ["Shimla", "Manali", "Dharamshala"],
  kashmir: ["Srinagar", "Gulmarg", "Pahalgam"],
  ladakh: ["Leh", "Kargil"],
  rajasthan: ["Jaipur", "Udaipur", "Jodhpur", "Jaisalmer"],
  uttarakhand: ["Dehradun", "Mussoorie", "Nainital", "Rishikesh"],
  sikkim: ["Gangtok", "Pelling"],
  andaman: ["Port Blair", "Diglipur"],
};

// Helpful city aliases for single-hub fallback
const DESTINATION_GEO_ALIASES: Record<string, string> = {
  goa: "Panaji",
  meghalaya: "Shillong",
  topslip: "Pollachi",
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

  if (
    params.weatherCode >= 95 ||
    params.weatherCode === 65 ||
    params.weatherCode === 82 ||
    (params.windGustsKmh !== null && params.windGustsKmh >= 65)
  ) {
    alerts.push({
      level: "critical",
      title:
        params.windGustsKmh !== null && params.windGustsKmh >= 65
          ? "Cyclone / Gale Force Gusts — Severe Disruption Risk"
          : "Storm / Heavy Rain — Flight & Transfer Disruption Risk",
      detail: "Severe precipitation or gale-force winds active. Confirm flight status, hill/road closures, and ferry timings.",
    });
  } else if (
    params.weatherCode === 63 ||
    params.weatherCode === 81 ||
    (params.precipChancePct !== null && params.precipChancePct >= 65)
  ) {
    alerts.push({
      level: "warning",
      title: `Heavy Rain / High Rain Risk (${params.precipChancePct ?? 70}%)`,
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

async function fetchSingleHubWeather(lookupTerm: string, originalQuery: string): Promise<DestinationWeatherReport | null> {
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
      query: originalQuery,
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

export async function fetchDestinationWeather(query: string): Promise<DestinationWeatherReport | null> {
  const clean = query.trim();
  if (!clean) return null;

  const key = clean.toLowerCase();
  const multiHubs = COUNTRY_REGION_HUBS[key];
  if (!multiHubs || multiHubs.length <= 1) {
    const lookupTerm = DESTINATION_GEO_ALIASES[key] || clean;
    return fetchSingleHubWeather(lookupTerm, clean);
  }

  const hubReports = (await Promise.all(multiHubs.map((hub) => fetchSingleHubWeather(hub, clean)))).filter(
    (r): r is DestinationWeatherReport => Boolean(r)
  );
  if (hubReports.length === 0) return null;

  const primary = hubReports[0];
  const aggregatedAlerts: RadarCriticalAlert[] = [];
  const regionHubs: RegionHubSnapshot[] = hubReports.map((hr) => {
    const severe = hr.alerts.filter((a) => a.level !== "ok");
    const worstLevel: "critical" | "warning" | "ok" = severe.some((a) => a.level === "critical")
      ? "critical"
      : severe.length > 0
        ? "warning"
        : "ok";
    for (const a of severe) {
      aggregatedAlerts.push({
        level: a.level,
        title: `${hr.resolvedName}: ${a.title}`,
        detail: a.detail,
      });
    }
    return {
      name: hr.resolvedName,
      temperatureC: hr.temperatureC,
      conditionLabel: hr.conditionLabel,
      precipChancePct: hr.precipChancePct,
      windGustsKmh: hr.windGustsKmh,
      alertLevel: worstLevel,
    };
  });

  // Sort critical alerts first so cyclones/storms anywhere in the country surface at the top
  aggregatedAlerts.sort((a, b) => (a.level === "critical" && b.level !== "critical" ? -1 : a.level !== "critical" && b.level === "critical" ? 1 : 0));

  if (aggregatedAlerts.length === 0) {
    aggregatedAlerts.push({
      level: "ok",
      title: `All ${hubReports.length} ${primary.country || clean} Hubs Clear — No Disruptions`,
      detail: `Monitored across ${hubReports.map((h) => h.resolvedName).join(", ")}.`,
    });
  }

  return {
    ...primary,
    resolvedName: `${hubReports.length} Hubs (${primary.resolvedName} + ${hubReports.length - 1})`,
    alerts: aggregatedAlerts.slice(0, 5),
    regionHubs,
  };
}
