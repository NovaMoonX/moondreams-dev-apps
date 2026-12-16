import { ChatGptMark, ClaudeMark, GeminiMark } from '@/components/BrandMarks';
import { getAssistantKey } from '@/utils/assistantNameUtils';

interface AssistantLogoProps {
  name: string;
  className?: string;
}

/** An outside assistant's brand mark by its name (Claude, ChatGPT, Gemini; any case), or nothing for a name the site doesn't know. */
function AssistantLogo({ name, className }: AssistantLogoProps) {
  const key = getAssistantKey(name);
  if (key === 'claude') return <ClaudeMark className={className} />;
  if (key === 'chatgpt') return <ChatGptMark className={className} />;
  if (key === 'gemini') return <GeminiMark className={className} />;
  return null;
}

export default AssistantLogo;
