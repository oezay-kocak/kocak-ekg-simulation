/** Publicly documented reference; simulation timings are deliberately distinguished. */
export const CLASSIC = {
  id: 'classic-2.3.2-de-monitor-v1', firmware: '2.3.2', manual: 'GER 2.3 · 04130.1 · 02/2015',
  source: 'https://www.arnsberg.de/fileadmin/user_upload/Bilder_und_pdf-Dateien/5.3/rettungsdienst/pdf-Dokumente/C3_Gebrauchsanweisung.pdf',
  gains: [.25, .5, 1, 2] as readonly number[], speeds: [12.5, 25, 50] as readonly number[],
  pauseMs: 60000, shutdownConfirmMs: 10000,
  // Training choices, NOT measured firmware response times or original storage format.
  bootMs: 3000, rhythmAlarmDelayMs: 5000, rateAlarmDelayMs: 5000, leadOffDelayMs: 1000,
  eventPreMs: 10000, eventPostMs: 5000,
} as const;

