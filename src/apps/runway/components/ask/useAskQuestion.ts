import { useEffect, useRef, useState } from 'react';

import { useAuth } from '@/hooks/useAuth';
import type { OnDeviceText } from '@/hooks/useOnDeviceText';
import { generateUuid } from '@/utils/idUtils';
import {
  buildRoutePrompt,
  readParams,
  readRoute,
  routeQuestions,
} from '@apps/runway/ask/route';
import {
  ASK_TOPICS,
  joinAnswers,
  listItemNames,
  NO_PARAMS,
} from '@apps/runway/ask/topics';
import type { AskFacts, AskParams, AskScreen } from '@apps/runway/ask/types';
import { keepAskPair, readAskPairs } from '@apps/runway/ask/visit';
import { acceptAnswer, buildAnswerPrompt } from '@apps/runway/ask/wording';

const WORDING_WAIT_MS = 1500;
const ROUTING_WAIT_MS = 8000;
const SLOW_MS = 300;

export interface AskTrace {
  question: string;
  topicId: string | null;
  score: number | null;
  routedBy: 'suggestion' | 'rules' | 'model' | 'nothing';
  routePrompt: string | null;
  routeReply: string | null;
  answerPrompt: string | null;
  modelText: string | null;
  isModel: boolean;
  reason: string | null;
}

const generateWithin = (
  model: OnDeviceText,
  request: { system: string; prompt: string },
  maxTokens: number,
  waitMs: number,
) => {
  const controller = new AbortController();
  return new Promise<string | null>((resolve) => {
    const timer = window.setTimeout(() => {
      controller.abort();
      resolve(null);
    }, waitMs);
    model
      .generate({ ...request, maxTokens, signal: controller.signal })
      .catch(() => null)
      .then((reply) => {
        window.clearTimeout(timer);
        resolve(reply);
      });
  });
};

export function useAskQuestion(
  facts: AskFacts,
  screen: AskScreen,
  model: OnDeviceText,
) {
  const uid = useAuth().user?.uid ?? '';
  const [pairs, setPairs] = useState(() => readAskPairs(uid));
  const [isBusy, setIsBusy] = useState(false);
  const [isSlow, setIsSlow] = useState(false);
  const [trace, setTrace] = useState<AskTrace | null>(null);
  const isGone = useRef(false);

  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  const findRoute = async (
    question: string,
    topicId: string | null,
    itemId: string | null,
  ) => {
    const none = { routePrompt: null, routeReply: null };
    if (topicId !== null) {
      return {
        ...none,
        topicId,
        params: { ...NO_PARAMS, itemId },
        score: null,
        routedBy: 'suggestion' as const,
      };
    }
    const { routes, leftOut } = routeQuestions(question, facts, screen);
    const [found, ...more] = routes;
    if (found)
      return {
        ...none,
        ...found,
        more,
        leftOut,
        routedBy: 'rules' as const,
      };
    const nothing = {
      ...none,
      topicId: null,
      params: NO_PARAMS as AskParams,
      score: null,
      routedBy: 'nothing' as const,
    };
    if (!model.isReady) return nothing;
    const request = buildRoutePrompt(question, facts);
    const reply = await generateWithin(model, request, 8, ROUTING_WAIT_MS);
    const routed = readRoute(reply, facts);
    return {
      ...nothing,
      params: readParams(question, facts).params,
      topicId: routed,
      routedBy: routed === null ? nothing.routedBy : ('model' as const),
      routePrompt: `${request.system}\n\n${request.prompt}`,
      routeReply: reply,
    };
  };

  const answerQuestion = async (
    question: string,
    topicId: string | null,
    itemId: string | null,
  ) => {
    const route = await findRoute(question, topicId, itemId);
    const findTopic = (id: string | null) =>
      ASK_TOPICS.find((entry) => entry.id === id);
    const topic = findTopic(route.topicId);
    const first = topic?.answer(facts, route.params) ?? null;
    const more = 'more' in route ? route.more : [];
    const leftOut = 'leftOut' in route ? route.leftOut : null;
    const others = more.flatMap((entry) => {
      const next = findTopic(entry.topicId)?.answer(facts, entry.params);
      return next ? [{ topicId: entry.topicId, answer: next }] : [];
    });
    const isJoined = others.length > 0 || leftOut !== null;
    const answer =
      first && isJoined
        ? joinAnswers([first, ...others.map((entry) => entry.answer)], leftOut)
        : first;
    // A tapped choice answers the topic that offered it.
    const choiceTopicId =
      first?.choices.length === 0
        ? others.find((entry) => entry.answer.choices.length > 0)?.topicId
        : undefined;
    const base = {
      question,
      topicId: choiceTopicId ?? route.topicId,
      score: route.score,
      routedBy: route.routedBy,
      routePrompt: route.routePrompt,
      routeReply: route.routeReply,
    };
    const prepared = {
      ...base,
      answerPrompt: null,
      modelText: null,
      isModel: false,
      reason: model.isReady ? 'nothing to word' : 'no model on this device',
    };
    if (!topic || !answer) return { trace: prepared, answer: null };
    if (!model.isReady || isJoined || answer.choices.length > 0)
      return { trace: prepared, answer };
    const request = buildAnswerPrompt(
      topic,
      answer,
      route.routedBy === 'suggestion' ? null : question,
    );
    const modelText = await generateWithin(model, request, 96, WORDING_WAIT_MS);
    const accepted = acceptAnswer(
      modelText,
      answer,
      listItemNames(facts).map((item) => item.name),
    );
    return {
      trace: {
        ...base,
        answerPrompt: `${request.system}\n\n${request.prompt}`,
        modelText,
        isModel: accepted.isModel,
        reason: accepted.reason,
      },
      answer: { ...answer, text: accepted.text },
    };
  };

  const ask = async (
    question: string,
    topicId: string | null = null,
    itemId: string | null = null,
  ) => {
    if (isBusy) return;
    setIsBusy(true);
    const slow = window.setTimeout(() => setIsSlow(true), SLOW_MS);
    try {
      const result = await answerQuestion(question, topicId, itemId);
      if (isGone.current) return;
      setPairs(
        keepAskPair(uid, {
          id: generateUuid(),
          topicId: result.trace.topicId,
          question,
          answer: result.answer?.text ?? null,
          door: result.answer?.door ?? null,
          hiddenText: result.answer?.hidden ?? null,
          choices: result.answer?.choices ?? [],
        }),
      );
      setTrace(result.trace);
    } finally {
      window.clearTimeout(slow);
      if (!isGone.current) {
        setIsSlow(false);
        setIsBusy(false);
      }
    }
  };

  return { pairs, ask, isBusy, isSlow, trace };
}
