import { PERSON_REASONS } from './personReports.js';
import { isPersonNumber, type ProblemReport } from './problemReports.js';
import { type Book, HEADINGS, shownAt, toConversation } from './reportDesk.js';
import { KEEP_IT_WORKING } from './reportSheet.js';

// Reports about a person, in a folder and a sheet of their own in the owner's Drive (reportDesk.ts does the work). Only
// she reads them and decides anything: whoever sorts the problems with Waybi has another sheet. This one holds no name
// and no word anyone wrote, since a sheet's version history can't be cleared; those are in the report's own file, which
// is deleted for good with the report.

/** "Staying the same" and "Fixed" would be the wrong things to say of a person. */
const STATUS_WORDS: Record<ProblemReport['status'], string> = {
  new: 'New',
  fixing: 'New',
  question: 'A question for them',
  fixed: 'Answered',
  same: 'Answered',
};

const NO_NAME = 'someone with no name set';
const ONLY_THE_OWNER =
  'This is about a person. Only the owner reads it and decides what to do: nobody else acts on it, sums it up or copies any of it elsewhere.';

const reasonOf = ({ about }: ProblemReport) =>
  about === null ? '' : PERSON_REASONS[about.reason];

export const PEOPLE: Book = {
  title: 'Waybi reports about people',
  headings: {
    ...HEADINGS,
    Reports: [
      'Number',
      'Status',
      'Sent',
      'What’s wrong',
      'What they wrote',
      'Picture',
    ],
  },
  files: 'waybi/meta/personReportFiles',
  answer: 'waybi/meta/personReportAnswer',
  isNumber: isPersonNumber,
  exampleNumber: 'WP-3',
  isAnswerCleared: true,
  answers: { 'A question for them': 'question', Answered: 'same' },
  toFileText: (number, report, zone) =>
    [
      `${number}, ${STATUS_WORDS[report.status]}`,
      ONLY_THE_OWNER,
      `From ${report.name ?? NO_NAME}, ${shownAt(report.sentAt, zone)}`,
      `About ${report.about?.name ?? NO_NAME}`,
      `What's wrong:\n${reasonOf(report)}`,
      `Their words:\n${report.words || 'None'}`,
      ...toConversation(report, zone),
    ].join('\n\n'),
  toDetails: (report) => [reasonOf(report)],
  toStatus: ({ status }) => STATUS_WORDS[status],
  howTo: {
    title: 'How this sheet works',
    intro:
      'These reports are about a person, and only you read them. Waybi fills in Reports by itself. You only ever write in Answers.',
    sections: [
      {
        heading: 'Answer the person who sent it',
        rows: [
          ['1. Open Answers', 'Use the next empty row.'],
          ['2. Report', 'Pick the report’s number, like WP-3.'],
          [
            '3. Your answer',
            'Write what the person who sent it will read. Leave out names and places, since Google keeps old versions of this sheet.',
          ],
          [
            '4. Then',
            'Pick what the report becomes: A question for them, or Answered.',
          ],
          [
            '5. Send it',
            'Tick the box. It goes out within about 10 minutes, and they’re notified.',
          ],
          [
            '6. What happened',
            'Shows Sent and the time, or what to fix. The box unticks itself. Once it’s sent, your words leave this sheet and are in the report’s file.',
          ],
        ],
      },
      {
        heading: 'What each status means',
        rows: [
          ['New', 'You haven’t answered it yet, or they wrote back.'],
          [
            'A question for them',
            'You asked the person who sent it something. What they write back is added to the report’s file. Set by your answer.',
          ],
          ['Answered', 'You told them what you found. Set by your answer.'],
        ],
      },
      {
        heading: 'Keep it private',
        rows: [
          ['Who reads these', 'Only you. Claude never opens this folder or sheet.'],
          ['The person it’s about', 'They’re never told.'],
          ['Sharing', 'Keep this folder to yourself.'],
        ],
      },
      KEEP_IT_WORKING,
      {
        heading: 'Good to know',
        rows: [
          [
            'What gets deleted',
            'Pictures after 30 days and the rest after a year, or sooner if either person deletes their account.',
          ],
          [
            'The report’s words',
            'They’re in the linked file, not here, so they can really be deleted.',
          ],
          [
            'Take something down',
            'https://github.com/NovaMoonX/moondreams-dev-apps/blob/main/docs/decisions/2026-12-28-waybi-person-reports.md#taking-something-down-or-closing-an-account',
          ],
        ],
      },
    ],
  },
};
