// No imports, so `check:owner-review` runs it with fakes in plain Node.

export type Undo = () => Promise<void>;

export type RecordThenPublish<T> =
  | { stage: 'record'; error: unknown }
  | { stage: 'publish'; result: T; isUndone: boolean }
  | { stage: 'thrown'; error: unknown; isUndone: boolean }
  | { stage: 'done'; result: T };

/**
 * The `Owner review` check re-runs when GitHub changes (an answer comment, a ticked line), so its record must already be
 * there: the record is written first, then GitHub; when the GitHub step fails or throws, the record is put back as it was.
 * `isUndone` is false only when that putting back failed too, so the caller can say the check may count it wrongly.
 */
export const recordThenPublish = async <T>(
  record: () => Promise<Undo>,
  publish: () => Promise<T>,
  isPublished: (result: T) => boolean,
  onUndoFailed: (error: unknown) => void = () => undefined,
): Promise<RecordThenPublish<T>> => {
  let undo: Undo;
  try {
    undo = await record();
  } catch (error) {
    return { stage: 'record', error };
  }
  const putBack = async () => {
    try {
      await undo();
      return true;
    } catch (error) {
      onUndoFailed(error);
      return false;
    }
  };
  let result: T;
  try {
    result = await publish();
  } catch (error) {
    return { stage: 'thrown', error, isUndone: await putBack() };
  }
  if (isPublished(result)) return { stage: 'done', result };
  return { stage: 'publish', result, isUndone: await putBack() };
};
