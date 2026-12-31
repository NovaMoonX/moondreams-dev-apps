import { REPORT_STATUSES, type ReportStatus } from './problemReports.js';
import type { Book, Tab } from './reportDesk.js';

// How a sheet of reports is laid out when it is made, as the requests Google's Sheets API takes. `setupRequests` is what
// the server needs to work: the two tabs, their headings, the tick and the choices. `lookRequests` makes it easy to read
// and hard to break: the **How to use** tab, widths, colors, and a warning before what the server fills in is changed.
// The server never writes to **How to use** again. Pure, so scripts/checks/waybiReportDesk.ts reads both.

export const HOW_TAB = 'How to use';
export const ANSWERS_TAB_ID = 1;
const HOW_TAB_ID = 2;
const ROWS = 1000;

export type HowTo = {
  title: string;
  intro: string;
  sections: { heading: string; rows: (readonly [string, string])[] }[];
};

/** The same in both sheets. */
export const KEEP_IT_WORKING: HowTo['sections'][number] = {
  heading: 'Keep the sheet working',
  rows: [
    ['Fine to do', 'Change column widths and colors, or filter rows.'],
    [
      'Don’t do',
      'Rename the Reports or Answers tab, change the words in their top row, or move or add columns. Waybi looks for them by name and place.',
    ],
    [
      'If something breaks',
      'Undo it, or put the tab name and top row back as they were. Rows in Reports are put right each night, so a deleted one comes back.',
    ],
  ],
};

const PLUM = '#463A5E';
const PALE_PLUM = '#EBE7F4';
const AMBER = '#D89933';
const GREEN = '#2D7C4F';
const PALE_GREEN = '#D7EDDC';
const PALE_RED = '#F9D8D6';
const WHITE = '#FFFFFF';

const STATUS_COLORS: Record<ReportStatus, string> = {
  new: '#FDEBC7',
  fixing: '#D5E7F9',
  question: '#E7DFF4',
  fixed: PALE_GREEN,
  same: '#E8E8EA',
};

const REPORT_WIDTHS: Record<string, number> = {
  Number: 100,
  Status: 190,
  Sent: 190,
  Screen: 190,
  Waybi: 100,
  'What’s wrong': 260,
  'What they wrote': 280,
  Picture: 280,
};
const ANSWER_WIDTHS: Record<string, number> = {
  Report: 120,
  'Your answer': 460,
  Then: 210,
  'Send it': 90,
  'What happened': 320,
};
const OTHER_WIDTH = 190;

const color = (hex: string) => ({
  rgbColor: {
    red: parseInt(hex.slice(1, 3), 16) / 255,
    green: parseInt(hex.slice(3, 5), 16) / 255,
    blue: parseInt(hex.slice(5, 7), 16) / 255,
  },
});

type Area = {
  sheetId: number;
  startRowIndex?: number;
  endRowIndex?: number;
  startColumnIndex?: number;
  endColumnIndex?: number;
};

/** One column of **Answers**, under its heading. */
const answersColumn = ({ headings }: Book, name: string): Area => {
  const at = headings.Answers.indexOf(name);
  return {
    sheetId: ANSWERS_TAB_ID,
    startRowIndex: 1,
    endRowIndex: ROWS,
    startColumnIndex: at,
    endColumnIndex: at + 1,
  };
};

export function setupRequests(book: Book, reportsTabId: number): object[] {
  const headings = (tab: Tab) => ({
    updateCells: {
      rows: [
        {
          values: book.headings[tab].map((stringValue) => ({
            userEnteredValue: { stringValue },
            userEnteredFormat: { textFormat: { bold: true } },
          })),
        },
      ],
      fields: 'userEnteredValue,userEnteredFormat.textFormat.bold',
      start: {
        sheetId: tab === 'Reports' ? reportsTabId : ANSWERS_TAB_ID,
        rowIndex: 0,
        columnIndex: 0,
      },
    },
  });
  return [
    {
      updateSheetProperties: {
        properties: {
          sheetId: reportsTabId,
          title: 'Reports',
          gridProperties: { frozenRowCount: 1 },
        },
        fields: 'title,gridProperties.frozenRowCount',
      },
    },
    {
      addSheet: {
        properties: {
          sheetId: ANSWERS_TAB_ID,
          title: 'Answers',
          gridProperties: { rowCount: ROWS, frozenRowCount: 1 },
        },
      },
    },
    headings('Reports'),
    headings('Answers'),
    {
      setDataValidation: {
        range: answersColumn(book, 'Send it'),
        rule: { condition: { type: 'BOOLEAN' }, strict: true },
      },
    },
    {
      setDataValidation: {
        range: answersColumn(book, 'Then'),
        rule: {
          condition: {
            type: 'ONE_OF_LIST',
            values: Object.keys(book.answers).map((userEnteredValue) => ({
              userEnteredValue,
            })),
          },
          inputMessage: 'Pick what the report becomes once your answer is sent.',
          strict: true,
          showCustomUi: true,
        },
      },
    },
  ];
}

const pad = (side: number) => ({ top: 6, bottom: 6, left: side, right: side });

const format = (range: Area, userEnteredFormat: Record<string, unknown>) => ({
  repeatCell: {
    range,
    cell: { userEnteredFormat },
    fields: Object.keys(userEnteredFormat)
      .map((field) => `userEnteredFormat.${field}`)
      .join(','),
  },
});

const widths = (sheetId: number, sizes: number[]) =>
  sizes.map((pixelSize, at) => ({
    updateDimensionProperties: {
      range: {
        sheetId,
        dimension: 'COLUMNS',
        startIndex: at,
        endIndex: at + 1,
      },
      properties: { pixelSize },
      fields: 'pixelSize',
    },
  }));

const tallHeadings = (sheetId: number) => ({
  updateDimensionProperties: {
    range: { sheetId, dimension: 'ROWS', startIndex: 0, endIndex: 1 },
    properties: { pixelSize: 38 },
    fields: 'pixelSize',
  },
});

const HEADING_LOOK = {
  backgroundColorStyle: color(PLUM),
  textFormat: { bold: true, foregroundColorStyle: color(WHITE) },
};

const colorWhen = (
  range: Area,
  type: string,
  value: string | null,
  look: object,
  index: number,
) => ({
  addConditionalFormatRule: {
    index,
    rule: {
      ranges: [range],
      booleanRule: {
        condition: {
          type,
          ...(value === null ? {} : { values: [{ userEnteredValue: value }] }),
        },
        format: look,
      },
    },
  },
});

/** Google asks before a person changes these. The server's own writes go through. */
const warn = (range: Area, description: string) => ({
  addProtectedRange: {
    protectedRange: { range, description, warningOnly: true },
  },
});

function reportsLook(book: Book, sheetId: number): object[] {
  const names = book.headings.Reports;
  const all = {
    sheetId,
    startRowIndex: 0,
    endRowIndex: ROWS,
    startColumnIndex: 0,
    endColumnIndex: names.length,
  };
  const at = names.indexOf('Status');
  const statuses = { ...all, startColumnIndex: at, endColumnIndex: at + 1 };
  const words = REPORT_STATUSES.map(
    (status) => [status, book.toStatus({ status, fixedIn: null })] as const,
  ).filter(
    ([, word], index, list) =>
      list.findIndex(([, other]) => other === word) === index,
  );
  return [
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          tabColorStyle: color(PLUM),
          gridProperties: { columnCount: names.length, frozenColumnCount: 1 },
        },
        fields:
          'tabColorStyle,gridProperties.columnCount,gridProperties.frozenColumnCount',
      },
    },
    ...widths(
      sheetId,
      names.map((name) => REPORT_WIDTHS[name] ?? OTHER_WIDTH),
    ),
    tallHeadings(sheetId),
    format(all, {
      padding: pad(10),
      textFormat: { bold: false, fontSize: 11 },
      verticalAlignment: 'MIDDLE',
      wrapStrategy: 'CLIP',
    }),
    // A rule and not the cells' own look: a row Google adds under the headings can copy how they look.
    colorWhen(all, 'CUSTOM_FORMULA', '=ROW()=1', HEADING_LOOK, 0),
    ...words.map(([status, word], index) =>
      colorWhen(
        statuses,
        // "Fixed in 0.1.8".
        status === 'fixed' ? 'TEXT_STARTS_WITH' : 'TEXT_EQ',
        word,
        {
          backgroundColorStyle: color(STATUS_COLORS[status]),
          ...(status === 'new' ? { textFormat: { bold: true } } : {}),
        },
        index + 1,
      ),
    ),
    warn({ sheetId }, 'Waybi fills this tab in by itself'),
  ];
}

function answersLook(book: Book): object[] {
  const sheetId = ANSWERS_TAB_ID;
  const names = book.headings.Answers;
  const top = {
    sheetId,
    startRowIndex: 0,
    endRowIndex: 1,
    startColumnIndex: 0,
    endColumnIndex: names.length,
  };
  const rest = { ...top, startRowIndex: 1, endRowIndex: ROWS };
  const column = (name: string) => answersColumn(book, name);
  const happened = column('What happened');
  const asText = { numberFormat: { type: 'TEXT' } };
  return [
    {
      updateSheetProperties: {
        properties: {
          sheetId,
          tabColorStyle: color(GREEN),
          gridProperties: { columnCount: names.length },
        },
        fields: 'tabColorStyle,gridProperties.columnCount',
      },
    },
    ...widths(
      sheetId,
      names.map((name) => ANSWER_WIDTHS[name] ?? OTHER_WIDTH),
    ),
    tallHeadings(sheetId),
    format(top, {
      ...HEADING_LOOK,
      textFormat: { ...HEADING_LOOK.textFormat, fontSize: 11 },
      padding: pad(10),
      verticalAlignment: 'MIDDLE',
      wrapStrategy: 'WRAP',
    }),
    format(rest, {
      padding: pad(10),
      textFormat: { fontSize: 11 },
      verticalAlignment: 'TOP',
      wrapStrategy: 'WRAP',
    }),
    // Kept as typed, so an answer that is only a number or a version isn't read as a number or a date.
    format(column('Report'), asText),
    format(column('Your answer'), asText),
    format(column('Send it'), { horizontalAlignment: 'CENTER' }),
    {
      setDataValidation: {
        range: column('Report'),
        rule: {
          condition: {
            type: 'ONE_OF_RANGE',
            values: [{ userEnteredValue: '=Reports!$A$1:$A' }],
          },
          inputMessage: `Pick the report’s number, like ${book.exampleNumber}.`,
          showCustomUi: true,
        },
      },
    },
    colorWhen(
      { ...rest, endColumnIndex: names.indexOf('Send it') },
      'CUSTOM_FORMULA',
      '=AND($D2=TRUE,A2="")',
      { backgroundColorStyle: color(PALE_RED) },
      0,
    ),
    colorWhen(
      happened,
      'TEXT_STARTS_WITH',
      'Sent',
      { backgroundColorStyle: color(PALE_GREEN) },
      1,
    ),
    colorWhen(
      happened,
      'NOT_BLANK',
      null,
      { backgroundColorStyle: color(PALE_RED) },
      2,
    ),
    warn(top, 'Waybi looks for these exact words'),
    warn(happened, 'Waybi fills this column in'),
  ];
}

/** The rows of **How to use**, top to bottom; one cell where the words go across both columns. */
export const howRows = ({ title, intro, sections }: HowTo): string[][] => [
  [title],
  [intro],
  ...sections.flatMap(({ heading, rows }) => [
    [],
    [heading],
    ...rows.map((row) => [...row]),
  ]),
];

function howLook({ howTo }: Book): object[] {
  const sheetId = HOW_TAB_ID;
  const rows = howRows(howTo);
  const headings = new Set(howTo.sections.map(({ heading }) => heading));
  const base = {
    padding: pad(12),
    verticalAlignment: 'TOP',
    wrapStrategy: 'WRAP',
  };
  const lookOf = (row: string[], at: number, column: number) => {
    if (at === 0)
      return {
        ...base,
        textFormat: {
          bold: true,
          fontSize: 20,
          foregroundColorStyle: color(PLUM),
        },
      };
    if (row.length === 1 && headings.has(row[0]))
      return {
        ...base,
        backgroundColorStyle: color(PALE_PLUM),
        textFormat: {
          bold: true,
          fontSize: 13,
          foregroundColorStyle: color(PLUM),
        },
      };
    const uri = row[column]?.startsWith('https://') ? row[column] : null;
    return {
      ...base,
      textFormat: {
        bold: row.length === 2 && column === 0,
        fontSize: 11,
        ...(uri === null ? {} : { link: { uri } }),
      },
    };
  };
  return [
    {
      addSheet: {
        properties: {
          sheetId,
          title: HOW_TAB,
          index: 0,
          tabColorStyle: color(AMBER),
          gridProperties: {
            rowCount: rows.length,
            columnCount: 2,
            hideGridlines: true,
          },
        },
      },
    },
    ...widths(sheetId, [220, 680]),
    {
      updateCells: {
        rows: rows.map((row, at) => ({
          values: [0, 1].map((column) => ({
            ...(row[column] === undefined
              ? {}
              : { userEnteredValue: { stringValue: row[column] } }),
            userEnteredFormat: lookOf(row, at, column),
          })),
        })),
        fields: 'userEnteredValue,userEnteredFormat',
        start: { sheetId, rowIndex: 0, columnIndex: 0 },
      },
    },
    ...rows.flatMap((row, at) =>
      row.length === 1
        ? [
            {
              mergeCells: {
                range: {
                  sheetId,
                  startRowIndex: at,
                  endRowIndex: at + 1,
                  startColumnIndex: 0,
                  endColumnIndex: 2,
                },
                mergeType: 'MERGE_ALL',
              },
            },
          ]
        : [],
    ),
    {
      autoResizeDimensions: {
        dimensions: {
          sheetId,
          dimension: 'ROWS',
          startIndex: 0,
          endIndex: rows.length,
        },
      },
    },
  ];
}

export const lookRequests = (book: Book, reportsTabId: number): object[] => [
  ...reportsLook(book, reportsTabId),
  ...answersLook(book),
  ...howLook(book),
];
