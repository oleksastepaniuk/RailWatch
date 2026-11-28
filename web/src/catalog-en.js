/**
 * English display text for the hand-curated railway records, whose catalog
 * entries are written in Ukrainian. The downloadable catalog is unchanged.
 */
const CROSSING_NOTE = 'Crossing of the Natural Earth 10 m railway with the GEM active fault, not the 2023 rupture line. Refine with USGS surface rupture lines and OpenStreetMap.';

export const CATALOG_EN = {
  'TR-01': {
    site: 'Şekeroba, east',
    description: 'Left-lateral offset of the rails where the East Anatolian Fault surface rupture crossed the track; buckling.',
    note: 'İTÜ: 37°16′13.62″N 36°47′0.678″E, 540 m. The Natural Earth × GEM crossing 0.8 km away agrees.',
    photos: 'İTÜ, Şekil 1.13, p. 19 | GEER Virtual Report, Fig. 24–25 | Photo C. Zabcı, 8 February 2023: https://twitter.com/CengizZabci/status/1623236454926229504/photo/1',
  },
  'TR-02': {
    site: 'Narlı, Narlı line',
    description: 'Track shifted 2.7 m to the left (MTA); cracks and rail buckling; slope instability of the railway embankment. Rupture of the Narlı segment.',
    note: 'Centre of Narlı. The exact location of the track offset is not published.',
    photos: 'METU, Fig. 8.2–8.4 | Risk Frontiers, Fig. 8 (photo H. S. Akyüz)',
  },
  'TR-03': {
    site: 'Türkoğlu, south: fault crossing',
    description: 'Rails bent on the fault line between Türkoğlu and İslahiye; track buckling near Türkoğlu, where the rupture meets the track at 30–85° in an S shape.',
    note: `${CROSSING_NOTE} GEER places the rupture across a road at 37.3706, 36.8692 (G45-04), so the true track crossing may be closer to that point.`,
    photos: 'Raillynews (photo, February 2023) | Materials and Structural Failures…, Fig. 22a–b',
  },
  'TR-04': {
    site: 'Türkoğlu: truss railway bridge',
    description: 'Truss bridge shifted off its bearing pads. The author attributes this to high accelerations and permanent ground deformation.',
    note: 'Bridge 60–150 m from the rupture near Türkoğlu. The position is the nearest crossing, an estimate.',
    photos: 'Aydan 2024, Fig. 17',
  },
  'TR-05': {
    site: 'Türkoğlu Lojistik Merkezi, rail freight terminal',
    description: 'Pavement cracks several metres long, with gravel and sand ejecta beside cracks and joints in the train loading yard. The report names no cause; the ejecta point to liquefaction.',
    photos: 'GEER-EERI 2023, Fig. 4.65',
  },
  'TR-06': {
    site: 'Gölbaşı station and the track towards Malatya',
    description: 'Overturned wagons, separated rail joints and laterally bent rails (İTÜ). Roadbed and ballast subsided through liquefaction-induced lateral spreading (JICA); a fault splay with liquefaction (Aydan). Roadbed replaced with concrete, January 2025.',
    note: 'Station coordinates 37°47′20″N 37°38′06″E. The damaged stretch is east of the station, on the Malatya side.',
    photos: 'İTÜ, Resim 21–23 (about p. 154) | JICA, ch. 6',
  },
  'TR-07': {
    site: 'Gölbaşı: lateral spreading south of the lake',
    description: 'Lateral spreading on the southern shore of Lake Gölbaşı, probably the same zone that damaged the track according to JICA. Useful as a ground deformation label for radar.',
    note: 'Reference coordinates of the drone photograph (Moss et al. 2025). Whether it reaches the track needs checking against OpenStreetMap.',
    photos: 'Moss et al. 2025, Fig. 14–15 | GEER Phase 3, Fig. 2.6',
  },
  'TR-08': {
    site: 'Tunnel T3 near Ozan village, Malatya–Narlı line',
    description: 'The Erkenek segment crossed the 680 m tunnel, built in 1933, at km 142+721 at about 80°: about 2.8 m of left-lateral offset and up to 28 cm vertical. About 48 m collapsed within a 145 m deformed section, rails lifted about 1 m near the exit, and a landslide at the exit portal closed the line.',
    note: `${CROSSING_NOTE} Ozan village lies at 37.820, 37.678.`,
    photos: 'Re-design of a railway tunnel… 2025, Fig. 3b–d, 4b | Yan et al. 2024, Fig. 4',
  },
  'TR-09': {
    site: 'Fevzipaşa: station, slopes and track',
    description: 'Rockfall onto the track near the station (MTA); the southern slope and a retaining wall collapsed and rolling stock derailed (JICA). GEER Site 50: “rockfalls and spreads, walls, train tracks”, PGA about 1.35 g.',
    note: 'GEER-EERI, Appendix A, Site 50. The station is 0.6 km away at 37.09883, 36.63862.',
    photos: 'JICA, ch. 6 | METU, Fig. 8.9 (roads nearby)',
  },
  'TR-10': {
    site: 'Near İslahiye: track on the Amanos segment',
    description: 'Displaced track near İslahiye along the ruptured Amanos segment (METU). The 9 km İslahiye–Fevzipaşa section was closed and reopened in November 2024.',
    note: CROSSING_NOTE,
  },
  'TR-11': {
    site: 'Fevzipaşa–İslahiye, 3 km of cuttings',
    description: 'Slope collapse in limestone cuttings, embankment slides and rockfall. The track had to be lifted.',
    note: 'The exact 3 km stretch is unknown. The geometry is the line between İslahiye and Fevzipaşa stations, about 8 km.',
    photos: 'JICA, ch. 6',
  },
  'TR-12': {
    site: 'Alman bridge, Gölbaşı–Malatya line',
    description: 'Cracks and spalling in the unreinforced piers of the arched reinforced-concrete bridge. Repaired with jackets, July 2023.',
    note: 'Chainage estimated: the rockfall shelter at about km 160 lies about 15 km from the bridge towards Malatya (JICA).',
    photos: 'JICA, ch. 6',
  },
  'TR-13': {
    site: 'Atatan hill: rockfall onto the track',
    description: 'Rockfall reached the track.',
    photos: 'Aydan 2024, Fig. 26',
  },
  'TR-14': {
    site: 'Varto Mezrası: truss bridge',
    description: 'Truss bridge shifted off its supports, 60–150 m from the rupture.',
    photos: 'Aydan 2024, Fig. 17',
  },
  'TR-15': {
    site: 'Candidate: Pazarcık segment crossing the track',
    description: 'The track crosses the fault here with no documented damage. The 164 km Pazarcık–Malatya section was closed.',
    note: CROSSING_NOTE,
  },
  'TR-16': {
    site: 'Candidate: Fevzipaşa–Nurdağı, Amanos segment crossing',
    description: 'The track crosses the fault here. The 14 km Fevzipaşa–Nurdağı section was closed. No specific damage is described.',
    note: CROSSING_NOTE,
  },
  'TR-N01': {
    site: 'Narlı, station KHMN: railway bridge and embankment',
    description: 'The railway bridge and embankment at the foot of the hill “performed well”, with minor damage to the retaining wall on the west side. About 5 km from the fault trace, so a useful negative.',
    photos: 'GEER-EERI 2023, Table 3.6',
  },
  'TR-N02': {
    site: 'Bahçe–Nurdağı tunnels, under construction',
    description: 'No damage to portals or segments, only rockfall near the Nurdağı portal. The line was under construction at the time and carried no traffic.',
    photos: 'METU, Fig. 4.8, 6.10',
  },
  'HR-01': {
    site: 'Sisak railway station',
    description: 'Severe damage to the station building, a cultural monument. The Zagreb–Sisak track was undamaged and trains kept stopping.',
    note: 'Coordinates of the bus station beside the railway station.',
    photos: 'HŽ Infrastruktura, 5 January 2021',
  },
  'HR-02': {
    site: 'Bridge over the Kupa (Sisak–Sisak Caprag); Lekenik and Greda stations',
    description: 'Reports of damage to the bridge and two stations, with the line closed temporarily. The only source is a search snippet. IFRC writes that nothing beyond Sisak station was damaged.',
  },
};
