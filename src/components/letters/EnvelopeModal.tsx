'use client';

import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Heart, Volume2, Sparkles } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import type { LetterDetail } from '@/types/database';

interface EnvelopeModalProps {
  letter: LetterDetail | null;
  loadingContent?: boolean;
  onClose: () => void;
}

export function EnvelopeModal({
  letter,
  loadingContent = false,
  onClose,
}: EnvelopeModalProps) {
  const [stage, setStage] = useState<'sealed' | 'breaking' | 'unfolded'>(
    'sealed'
  );
  const [sealBroken, setSealBroken] = useState(false);

  const letterId = letter?.id ?? null;

  useEffect(() => {
    if (!letterId) return;
    setStage('sealed');
    setSealBroken(false);
    const t1 = setTimeout(() => setStage('breaking'), 80);
    const t2 = setTimeout(() => setSealBroken(true), 240);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [letterId]);

  useEffect(() => {
    if (sealBroken && !loadingContent && letterId) {
      setStage('unfolded');
    }
  }, [sealBroken, loadingContent, letterId]);

  if (!letter) return null;

  const imageAttachments = letter.attachments.filter(
    (a) => a.attachment_type === 'image'
  );
  const audioAttachments = letter.attachments.filter(
    (a) => a.attachment_type === 'audio'
  );

  return (
    <Modal open={Boolean(letter)} onClose={onClose} maxWidthClass="max-w-2xl">
      <div className="flex flex-col items-center gap-6">
        <AnimatePresence mode="wait">
          {stage !== 'unfolded' ? (
            <motion.div
              key="envelope-animation"
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.97 }}
              transition={{ duration: 0.22 }}
              onClick={() => {
                if (!loadingContent) setStage('unfolded');
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setStage('unfolded');
              }}
              className="w-full max-w-md py-6 flex flex-col items-center gap-5 cursor-pointer"
            >
              {/* Animated Envelope */}
              <div
                className="relative w-full h-56 rounded-xl border border-champagne/45 shadow-2xl overflow-hidden flex items-center justify-center"
                style={{ backgroundColor: letter.envelope_color }}
              >
                {/* Flap triangle */}
                <motion.div
                  animate={
                    stage === 'breaking'
                      ? { rotateX: 165, opacity: 0.5 }
                      : { rotateX: 0, opacity: 1 }
                  }
                  transition={{ duration: 0.6 }}
                  style={{ transformOrigin: 'top center' }}
                  className="absolute inset-x-0 top-0 h-28 bg-midnight-plum/25 border-b border-champagne/30"
                />

                {/* Wax Seal */}
                <motion.div
                  animate={
                    stage === 'breaking'
                      ? { scale: 1.35, opacity: 0, rotate: 24 }
                      : { scale: 1, opacity: 1, rotate: 0 }
                  }
                  transition={{ duration: 0.45 }}
                  className="relative z-10 w-16 h-16 rounded-full bg-[#64165D] border-2 border-[#C6F0E4] shadow-xl flex items-center justify-center text-[#EDFCF7]"
                >
                  <Heart className="w-7 h-7 fill-current" />
                </motion.div>

                <span className="absolute bottom-4 font-quote italic text-quote-md text-white drop-shadow-sm px-4 text-center">
                  {letter.title}
                </span>
              </div>

              <p className="font-quote italic text-quote-md text-gold-accent flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                <span>Breaking the wax seal...</span>
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="unfolded-letter"
              initial={{ opacity: 0, y: 30, rotateX: -20 }}
              animate={{ opacity: 1, y: 0, rotateX: 0 }}
              transition={{ duration: 0.5, ease: [0.2, 0, 0, 1] }}
              className="w-full paper-ivory rounded-xl border border-champagne/50 p-6 sm:p-10 shadow-2xl flex flex-col gap-6"
            >
              <div className="border-b border-burgundy/15 pb-4 flex flex-col gap-1">
                <span className="font-label text-label-sm text-burgundy uppercase tracking-widest">
                  {letter.category}
                </span>
                <h2 className="font-display text-headline-md sm:text-headline-lg text-dark-wine">
                  {letter.title}
                </h2>
                <span className="font-body text-body-sm text-dark-wine/60">
                  Written{' '}
                  {new Date(letter.created_at).toLocaleDateString('en-US', {
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </span>
              </div>

              <div className="font-handwritten text-2xl sm:text-[26px] leading-relaxed text-dark-wine whitespace-pre-line">
                {letter.content}
              </div>

              {imageAttachments.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  {imageAttachments.map((img) =>
                    img.signed_url ? (
                      <div
                        key={img.id}
                        className="bg-warm-cream p-2 pb-4 rounded-sm shadow-md border border-dark-wine/10"
                      >
                        <img
                          src={img.signed_url}
                          alt="Letter photograph"
                          className="w-full h-48 object-cover rounded-sm"
                        />
                      </div>
                    ) : null
                  )}
                </div>
              )}

              {audioAttachments.length > 0 && (
                <div className="rounded-lg bg-[#C6F0E4] border border-[#64165D]/30 p-4 flex flex-col gap-2">
                  <div className="flex items-center gap-2 text-burgundy">
                    <Volume2 className="w-4 h-4" />
                    <span className="font-label text-label-md">
                      Recorded Voice Note
                    </span>
                  </div>
                  {audioAttachments.map((aud) =>
                    aud.signed_url ? (
                      <audio
                        key={aud.id}
                        controls
                        src={aud.signed_url}
                        className="w-full"
                      />
                    ) : null
                  )}
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Modal>
  );
}
