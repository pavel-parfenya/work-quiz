'use client';

import { useState } from 'react';
import { QuestionEditor } from '@/components/question-form/QuestionEditor';
import { useCategories } from '@/hooks/use-categories';
import { useEditorViewport } from '@/hooks/use-editor-viewport';
import type { QuestionDraft } from '@/lib/question-draft';

export interface AdminQuestionEditorProps {
  questionId: string;
  author: string;
  initialDraft: QuestionDraft;
  onCancel: () => void;
  onSaved: () => void;
  onSessionExpired: () => void;
}

export function AdminQuestionEditor({
  questionId,
  author,
  initialDraft,
  onCancel,
  onSaved,
  onSessionExpired,
}: AdminQuestionEditorProps) {
  const mobile = useEditorViewport();
  const { categories } = useCategories();
  const [draft, setDraft] = useState<QuestionDraft>(initialDraft);
  const [sending, setSending] = useState(false);

  return (
    <div className="admin-editor">
      <QuestionEditor
        author={author}
        categories={categories}
        mobile={mobile}
        hidden={false}
        questionId={questionId}
        mode="admin"
        draft={draft}
        setDraft={setDraft}
        onShowQuestions={onCancel}
        onAuthorChange={onSessionExpired}
        onSaved={onSaved}
        onClosed={onCancel}
        sending={sending}
        setSending={setSending}
      />
    </div>
  );
}
