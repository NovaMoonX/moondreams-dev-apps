import { PERSON_REASONS } from './personReports.js';
import { isPersonNumber, type ProblemReport } from './problemReports.js';
import { type Book, HEADINGS, shownAt, toConversation } from './reportDesk.js';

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
};
