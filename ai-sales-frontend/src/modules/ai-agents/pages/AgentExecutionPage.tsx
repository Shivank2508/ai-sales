import React, { useState, useEffect, useRef, useCallback } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useCampaigns, useCallLeadWithAI } from "../../campaigns/hooks/useCampaigns";
import { RealtimeVoiceClient, AudioStreamPlayer } from "../../../voice/realtimeVoice";
import { useSurveys, useSurvey } from "../../surveys/hooks/useSurveys";
import { useLeads } from "../../leads/hooks/useLeads";
import { VoiceWave } from "../../../components/common/VoiceWave";
import { Mic, MicOff, Phone, PhoneOff, Volume2, VolumeX } from "lucide-react";

type CallActivityState = "idle" | "connecting" | "speaking" | "listening" | "processing" | "completed";

interface LiveCaption {
  speaker: "ai" | "user" | "system" | "listening";
  text: string;
  isInterim?: boolean;
}

// Browsers can take seconds to finalise a short word, so a transcript that stops
// changing is accepted early: quickly for complete answers, slower for sentences.
const SHORT_ANSWER = /^(yes|yeah|yep|no|nope|nah|know|maybe|haan|nahi|हाँ|हां|जी|नहीं|नो|शायद)[.!]?$/i;
const SHORT_ANSWER_PAUSE_MS = 500;
const SENTENCE_PAUSE_MS = 1300;

export const AgentExecutionPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const { data: campaigns, isLoading: campaignsLoading } = useCampaigns();
  const { data: surveys, isLoading: surveysLoading } = useSurveys();
  const { data: leads } = useLeads();
  const callLeadMutation = useCallLeadWithAI();

  // Campaign, Survey & Lead Selections
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("");
  const [selectedSurveyId, setSelectedSurveyId] = useState<string>("");
  const [selectedLeadId, setSelectedLeadId] = useState<string>("");
  const [customLeadName, setCustomLeadName] = useState<string>("Select a lead");
  const [customLeadPhone, setCustomLeadPhone] = useState<string>("");
  const [selectedLang, setSelectedLang] = useState<string>("en-IN");

  // Load detailed survey data (milestones & questions)
  const { data: activeSurveyDetail } = useSurvey(selectedSurveyId);

  // Call Telephony State
  const [callActive, setCallActive] = useState<boolean>(false);
  const [callDuration, setCallDuration] = useState<number>(0);
  const [callActivityState, setCallActivityState] = useState<CallActivityState>("idle");
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [surveySessionId, setSurveySessionId] = useState<string | undefined>(undefined);

  // Survey Milestones Tracking
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(1);
  const [currentQuestionId, setCurrentQuestionId] = useState<string>("");
  const [isCallCompleted, setIsCallCompleted] = useState<boolean>(false);

  // Voice Controls State
  const [isMicListening, setIsMicListening] = useState<boolean>(false);
  const [isPlayingVoice, setIsPlayingVoice] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isSpeakerMuted, setIsSpeakerMuted] = useState<boolean>(false);

  // Live Spoken Caption
  const [liveCaption, setLiveCaption] = useState<LiveCaption>({
    speaker: "system",
    text: "Ready.",
  });

  // Reference pointers to completely eliminate stale closures in async callbacks
  const callActiveRef = useRef<boolean>(false);
  const isPlayingVoiceRef = useRef<boolean>(false);
  const isSendingRef = useRef<boolean>(false);
  const isMutedRef = useRef<boolean>(false);
  const completedRef = useRef<boolean>(false);
  const callTokenRef = useRef<number>(0); // Changes on every start/hang-up to discard stale async work
  const isSpeakerMutedRef = useRef<boolean>(false);
  const selectedCampaignIdRef = useRef<string>("");
  const selectedSurveyIdRef = useRef<string>("");
  const selectedLeadIdRef = useRef<string>("");
  const conversationIdRef = useRef<string | undefined>(undefined);
  const surveySessionIdRef = useRef<string | undefined>(undefined);
  const currentQuestionIndexRef = useRef<number>(1);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const recognitionRef = useRef<any>(null);
  const realtimeClientRef = useRef<RealtimeVoiceClient | null>(null);
  const streamPlayerRef = useRef<AudioStreamPlayer>(new AudioStreamPlayer());

  // Handler Ref to allow recognition.onresult to always invoke the latest function instance
  const handleSendVoiceReplyRef = useRef<(text: string) => Promise<void>>(async () => {});

  // Sync ref values
  useEffect(() => {
    callActiveRef.current = callActive;
  }, [callActive]);

  useEffect(() => {
    isPlayingVoiceRef.current = isPlayingVoice;
  }, [isPlayingVoice]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isSpeakerMutedRef.current = isSpeakerMuted;
  }, [isSpeakerMuted]);

  useEffect(() => {
    selectedCampaignIdRef.current = selectedCampaignId;
  }, [selectedCampaignId]);

  useEffect(() => {
    selectedSurveyIdRef.current = selectedSurveyId;
  }, [selectedSurveyId]);

  useEffect(() => {
    selectedLeadIdRef.current = selectedLeadId;
  }, [selectedLeadId]);

  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    surveySessionIdRef.current = surveySessionId;
  }, [surveySessionId]);

  useEffect(() => {
    currentQuestionIndexRef.current = currentQuestionIndex;
  }, [currentQuestionIndex]);

  // Pre-initialize reusable audio element on component mount
  useEffect(() => {
    if (!activeAudioRef.current && typeof window !== "undefined") {
      activeAudioRef.current = new Audio();
    }
  }, []);

  // The survey that belongs to a campaign, or "" when it has none
  const findCampaignSurveyId = (cId: string): string => {
    const linked = campaigns?.find((c) => c._id === cId)?.surveyId;
    return linked?.toString() || surveys?.find((s) => s.campaignId === cId)?._id || "";
  };

  // Auto-select initial campaign, survey & lead with query param priority
  useEffect(() => {
    const paramCampId = searchParams.get("campaignId");
    const paramSurveyId = searchParams.get("surveyId");

    if (paramCampId && campaigns && campaigns.length > 0) {
      const foundCamp = campaigns.find((c) => c._id === paramCampId);
      if (foundCamp) {
        setSelectedCampaignId(foundCamp._id);
        selectedCampaignIdRef.current = foundCamp._id;

        if (paramSurveyId) {
          setSelectedSurveyId(paramSurveyId);
          selectedSurveyIdRef.current = paramSurveyId;
        } else if (foundCamp.surveyId) {
          setSelectedSurveyId(foundCamp.surveyId.toString());
          selectedSurveyIdRef.current = foundCamp.surveyId.toString();
        }
        return;
      }
    }

    if (campaigns && campaigns.length > 0 && !selectedCampaignId && !surveysLoading) {
      // Prefer a campaign that can actually be called
      const camp = campaigns.find((c) => findCampaignSurveyId(c._id)) || campaigns[0];
      setSelectedCampaignId(camp._id);
      selectedCampaignIdRef.current = camp._id;
      if (camp.surveyId) {
        setSelectedSurveyId(camp.surveyId.toString());
        selectedSurveyIdRef.current = camp.surveyId.toString();
      }
    }
  }, [campaigns, surveysLoading, searchParams, selectedCampaignId]);

  useEffect(() => {
    const paramSurveyId = searchParams.get("surveyId");
    if (paramSurveyId && surveys && surveys.length > 0) {
      const foundSurvey = surveys.find((s) => s._id === paramSurveyId);
      if (foundSurvey) {
        setSelectedSurveyId(foundSurvey._id);
        selectedSurveyIdRef.current = foundSurvey._id;
        return;
      }
    }

    if (selectedCampaignId && surveys && !selectedSurveyId) {
      const match = findCampaignSurveyId(selectedCampaignId);
      if (match) {
        setSelectedSurveyId(match);
        selectedSurveyIdRef.current = match;
      }
    }
  }, [surveys, searchParams, selectedCampaignId, selectedSurveyId, campaigns]);

  useEffect(() => {
    if (leads && leads.length > 0 && !selectedLeadId) {
      const paramLeadId = searchParams.get("leadId");
      selectLead(leads.find((l) => l._id === paramLeadId)?._id || leads[0]._id);
    }
  }, [leads, selectedLeadId, searchParams]);

  // When campaign changes, auto-link to matching survey if possible
  const handleCampaignChange = (cId: string) => {
    setSelectedCampaignId(cId);
    selectedCampaignIdRef.current = cId;
    const surveyId = findCampaignSurveyId(cId);
    setSelectedSurveyId(surveyId);
    selectedSurveyIdRef.current = surveyId;
  };

  const selectLead = (leadId: string) => {
    const lead = leads?.find((l) => l._id === leadId);
    if (!lead) return;
    setSelectedLeadId(leadId);
    selectedLeadIdRef.current = leadId;
    setCustomLeadName(`${lead.firstName || ""} ${lead.lastName || ""}`.trim() || "Unnamed lead");
    setCustomLeadPhone(lead.phone || "No phone number");
  };

  // Call timer increment
  useEffect(() => {
    let interval: any = null;
    if (callActive) {
      interval = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else {
      setCallDuration(0);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [callActive]);

  // Stop current active audio
  const stopAudio = useCallback(() => {
    try {
      streamPlayerRef.current?.stop();
    } catch {}
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
      } catch (e) {}
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    isPlayingVoiceRef.current = false;
    setIsPlayingVoice(false);
  }, []);

  // Stop microphone listening
  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch (e) {}
      recognitionRef.current = null;
    }
    setIsMicListening(false);
  }, []);

  // Fallback Web Speech Synthesis if TTS audio is unavailable or blocked
  const fallbackSpeechSynthesis = useCallback(
    (text: string, onDone?: () => void) => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.resume(); // Fix known Chromium queue lock bug
        const cleanText = text.replace(/[*_#`]/g, "");
        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.rate = 1.05;
        utterance.pitch = 1.0;
        utterance.lang = selectedLang.startsWith("hi") ? "hi-IN" : "en-IN";

        utterance.onstart = () => {
          isPlayingVoiceRef.current = true;
          setIsPlayingVoice(true);
          setCallActivityState("speaking");
        };

        utterance.onend = () => {
          isPlayingVoiceRef.current = false;
          setIsPlayingVoice(false);
          if (onDone) {
            onDone();
          } else if (callActiveRef.current) {
            setCallActivityState("listening");
            setLiveCaption({
              speaker: "listening",
              text: "Your turn to answer.",
            });
            setTimeout(() => startContinuousListening(), 250);
          }
        };

        utterance.onerror = () => {
          isPlayingVoiceRef.current = false;
          setIsPlayingVoice(false);
          if (onDone) {
            onDone();
          } else if (callActiveRef.current) {
            setCallActivityState("listening");
            setTimeout(() => startContinuousListening(), 300);
          }
        };

        window.speechSynthesis.speak(utterance);
      } else {
        isPlayingVoiceRef.current = false;
        setIsPlayingVoice(false);
        if (onDone) {
          onDone();
        } else if (callActiveRef.current) {
          setCallActivityState("listening");
          setTimeout(() => startContinuousListening(), 300);
        }
      }
    },
    [selectedLang]
  );

  // Play audio streamed from backend TTS
  const speakWithAI = useCallback(
    (text: string, base64Audio?: string, mimeType: string = "audio/wav", onDone?: () => void) => {
      stopListening();
      setLiveCaption({ speaker: "ai", text, isInterim: false });
      setCallActivityState("speaking");

      if (isSpeakerMutedRef.current) {
        if (callActiveRef.current) {
          setCallActivityState("listening");
          setTimeout(() => startContinuousListening(), 300);
        }
        if (onDone) onDone();
        return;
      }

      if (base64Audio) {
        try {
          const audio = activeAudioRef.current || new Audio();
          activeAudioRef.current = audio;

          // Reset audio element state
          audio.pause();
          audio.src = `data:${mimeType};base64,${base64Audio}`;
          audio.currentTime = 0;
          audio.volume = 1.0;

          isPlayingVoiceRef.current = true;
          setIsPlayingVoice(true);

          audio.onended = () => {
            isPlayingVoiceRef.current = false;
            setIsPlayingVoice(false);
            if (onDone) {
              onDone();
            } else if (callActiveRef.current) {
              setCallActivityState("listening");
              setLiveCaption({
                speaker: "listening",
                text: "Your turn to answer.",
              });
              setTimeout(() => {
                startContinuousListening();
              }, 200);
            }
          };

          audio.onerror = (e) => {
            console.warn("Audio element error, falling back to speech synthesis:", e);
            fallbackSpeechSynthesis(text, onDone);
          };

          const playPromise = audio.play();
          if (playPromise !== undefined) {
            playPromise.catch((err) => {
              console.warn("Audio play() blocked, using speech synthesis fallback:", err);
              fallbackSpeechSynthesis(text, onDone);
            });
          }
          return;
        } catch (e) {
          fallbackSpeechSynthesis(text, onDone);
          return;
        }
      }

      fallbackSpeechSynthesis(text, onDone);
    },
    [fallbackSpeechSynthesis]
  );

  // Continuous Hands-free Speech Recognition (No Click to Speak, Ever)
  const startContinuousListening = useCallback(() => {
    if (!callActiveRef.current || isMutedRef.current || isPlayingVoiceRef.current || isSendingRef.current) {
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setLiveCaption({
        speaker: "system",
        text: "This browser cannot listen to your voice. Please use Google Chrome or Microsoft Edge.",
      });
      return;
    }

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (e) {}
        recognitionRef.current = null;
      }

      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = selectedLang;

      recognition.onstart = () => {
        setIsMicListening(true);
        setCallActivityState("listening");
      };

      let submitted = false;
      let pauseTimer: ReturnType<typeof setTimeout> | undefined;
      const submit = (spokenText: string) => {
        clearTimeout(pauseTimer);
        // Ignore a recogniser that already answered or was replaced, muted or hung up
        if (submitted || recognitionRef.current !== recognition) return;
        submitted = true;
        setLiveCaption({ speaker: "user", text: spokenText, isInterim: false });
        setIsMicListening(false);
        handleSendVoiceReplyRef.current(spokenText); // Always the latest function instance
        try {
          recognition.abort();
        } catch (e) {}
      };

      recognition.onresult = (event: any) => {
        if (submitted) return;
        clearTimeout(pauseTimer);
        let interim = "";
        let final = "";
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            final += event.results[i][0].transcript;
          } else {
            interim += event.results[i][0].transcript;
          }
        }

        if (interim) {
          setLiveCaption({ speaker: "user", text: interim, isInterim: true });
          const heard = interim.trim();
          if (heard && !final) {
            pauseTimer = setTimeout(
              () => submit(heard),
              SHORT_ANSWER.test(heard) ? SHORT_ANSWER_PAUSE_MS : SENTENCE_PAUSE_MS
            );
          }
        }

        if (final && final.trim()) {
          submit(final.trim());
        }
      };

      recognition.onerror = (event: any) => {
        if (event.error !== "no-speech" && event.error !== "aborted") {
          console.warn("Speech recognition notice:", event.error);
        }
        setIsMicListening(false);
        if (event.error === "not-allowed" || event.error === "service-not-allowed" || event.error === "audio-capture") {
          // Retrying cannot help until the user grants access and unmutes
          setIsMuted(true);
          isMutedRef.current = true;
          setLiveCaption({
            speaker: "system",
            text: "Microphone is blocked. Allow microphone access in your browser, then turn the mic on.",
          });
          return;
        }
        // Automatically restart listening if call remains active
        if (callActiveRef.current && !isPlayingVoiceRef.current && !isSendingRef.current && !isMutedRef.current) {
          setTimeout(() => {
            if (callActiveRef.current && !isPlayingVoiceRef.current && !isSendingRef.current && !isMutedRef.current) {
              startContinuousListening();
            }
          }, 200);
        }
      };

      recognition.onend = () => {
        setIsMicListening(false);
        // Continuous hands-free loop restart
        if (callActiveRef.current && !isPlayingVoiceRef.current && !isSendingRef.current && !isMutedRef.current) {
          setTimeout(() => {
            if (callActiveRef.current && !isPlayingVoiceRef.current && !isSendingRef.current && !isMutedRef.current) {
              startContinuousListening();
            }
          }, 150);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.warn("Speech recognition start error:", err);
      setIsMicListening(false);
    }
  }, [selectedLang]);

  // Send Recognized Spoken Answer to Backend (Natural Conversation Turn)
  const handleSendVoiceReply = async (spokenText: string) => {
    const campaignId = selectedCampaignIdRef.current;
    if (!spokenText.trim() || !campaignId || isSendingRef.current) return;

    isSendingRef.current = true;
    stopAudio();
    stopListening();
    setCallActivityState("processing");
    setLiveCaption({ speaker: "user", text: spokenText.trim(), isInterim: false });

    // If streaming client is active, send over WebSocket directly
    // isSendingRef stays set until the answer, an error or a disconnect arrives
    if (realtimeClientRef.current) {
      realtimeClientRef.current.sendUserMessage(spokenText.trim());
      return;
    }

    const callToken = callTokenRef.current;

    try {
      const targetLeadId = selectedLeadIdRef.current;
      const res = await callLeadMutation.mutateAsync({
        campaignId,
        surveyId: selectedSurveyIdRef.current,
        leadId: targetLeadId,
        customerReply: spokenText.trim(),
        conversationId: conversationIdRef.current,
        surveySessionId: surveySessionIdRef.current,
      });
      if (callTokenRef.current !== callToken) return;

      if (res.conversationId) {
        setConversationId(res.conversationId);
        conversationIdRef.current = res.conversationId;
      }
      if (res.surveySessionId) {
        setSurveySessionId(res.surveySessionId);
        surveySessionIdRef.current = res.surveySessionId;
      }
      if (res.currentQuestionIndex) {
        setCurrentQuestionIndex(res.currentQuestionIndex);
        currentQuestionIndexRef.current = res.currentQuestionIndex;
      }
      if (res.currentQuestionId) {
        setCurrentQuestionId(res.currentQuestionId);
      }

      // Check if survey has reached conclusion
      if (res.completed) {
        setIsCallCompleted(true);
        speakWithAI(
          res.openingSpeech || "Thank you so much for your time and feedback. Have a great day!",
          res.audioBase64,
          res.mimeType || "audio/wav",
          finishCall
        );
        return;
      }

      // Normal next question turn
      speakWithAI(res.openingSpeech || "Thank you.", res.audioBase64, res.mimeType || "audio/wav");
    } catch (err: any) {
      if (callTokenRef.current !== callToken) return;
      setCallActivityState("listening");
      setLiveCaption({
        speaker: "system",
        text: `Voice processing notice: ${err.message || "Line active. Please continue speaking."}`,
        isInterim: false,
      });
      if (callActiveRef.current && !isMutedRef.current) {
        setTimeout(() => {
          if (!isSendingRef.current) {
            startContinuousListening();
          }
        }, 800);
      }
    } finally {
      if (callTokenRef.current === callToken) isSendingRef.current = false;
    }
  };

  // Keep handleSendVoiceReplyRef always updated to latest function instance
  useEffect(() => {
    handleSendVoiceReplyRef.current = handleSendVoiceReply;
  });

  // The survey reached its end and the goodbye has been spoken
  const finishCall = () => {
    callTokenRef.current++;
    realtimeClientRef.current?.disconnect();
    realtimeClientRef.current = null;
    stopListening();
    streamPlayerRef.current.close();
    setCallActive(false);
    callActiveRef.current = false;
    isSendingRef.current = false;
    setCallActivityState("completed");
    setLiveCaption({
      speaker: "system",
      text: "Survey call completed. Responses have been saved.",
      isInterim: false,
    });
  };

  // The AI finished speaking: hand the turn to the customer, or end the call
  const handleSpeechFinished = () => {
    isPlayingVoiceRef.current = false;
    setIsPlayingVoice(false);
    if (!callActiveRef.current) return;
    if (completedRef.current) {
      finishCall();
      return;
    }
    setCallActivityState("listening");
    setLiveCaption({ speaker: "listening", text: "Your turn to answer." });
    setTimeout(() => startContinuousListening(), 250);
  };

  // Start Call Handler
  const handleStartCall = async () => {
    const campaignId = selectedCampaignIdRef.current || selectedCampaignId;
    if (!campaignId) return;

    const targetLeadId = selectedLeadIdRef.current || selectedLeadId;
    if (!targetLeadId) return;
    const callToken = ++callTokenRef.current;
    const isCurrentCall = () => callTokenRef.current === callToken;

    // Unlock audio context on user gesture
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.load();
      } catch (e) {}
    }

    setCallActive(true);
    callActiveRef.current = true;
    setIsCallCompleted(false);
    completedRef.current = false;
    isSendingRef.current = false;
    setConversationId(undefined);
    conversationIdRef.current = undefined;
    setSurveySessionId(undefined);
    surveySessionIdRef.current = undefined;
    setCurrentQuestionIndex(1);
    currentQuestionIndexRef.current = 1;
    setCallDuration(0);
    setCallActivityState("connecting");
    setLiveCaption({
      speaker: "system",
      text: `Calling ${customLeadName}...`,
      isInterim: false,
    });

    // 1. Try Streaming Mode via WebSocket
    try {
      const player = new AudioStreamPlayer();
      player.unlock();
      streamPlayerRef.current = player;
      player.setOnPlayEnd(handleSpeechFinished);

      let answerText = "";
      let hasAudio = false;

      const client = new RealtimeVoiceClient({
        onReady: (convId, details) => {
          if (convId) {
            setConversationId(convId);
            conversationIdRef.current = convId;
          }
          if (details?.surveySessionId) {
            setSurveySessionId(details.surveySessionId);
            surveySessionIdRef.current = details.surveySessionId;
          }
        },
        onSurveyState: (state) => {
          if (state.currentQuestionIndex) {
            setCurrentQuestionIndex(state.currentQuestionIndex);
            currentQuestionIndexRef.current = state.currentQuestionIndex;
          }
          if (state.currentQuestionId) {
            setCurrentQuestionId(state.currentQuestionId);
          }
          if (state.completed) {
            completedRef.current = true;
            setIsCallCompleted(true);
          }
        },
        onThinking: () => {
          setCallActivityState("processing");
        },
        onAnswer: (text) => {
          answerText = text;
          hasAudio = false;
          isSendingRef.current = false;
          stopListening();
          isPlayingVoiceRef.current = true;
          setIsPlayingVoice(true);
          setLiveCaption({ speaker: "ai", text, isInterim: false });
          setCallActivityState("speaking");
        },
        onAudio: (audioBase64, mimeType) => {
          hasAudio = true;
          if (!isSpeakerMutedRef.current) player.enqueueChunk(audioBase64, mimeType);
        },
        onDone: () => {
          if (hasAudio || isSpeakerMutedRef.current) {
            player.markEnd();
          } else {
            // Cloud voice unavailable: read the text with the browser voice
            fallbackSpeechSynthesis(answerText, handleSpeechFinished);
          }
        },
        onError: (err) => {
          isSendingRef.current = false;
          handleSpeechFinished();
          setLiveCaption({ speaker: "system", text: `${err}. Please say that again.`, isInterim: false });
        },
        onClose: () => {
          // Continue the same survey session over HTTP
          realtimeClientRef.current = null;
          isSendingRef.current = false;
          if (isPlayingVoiceRef.current && hasAudio) {
            player.markEnd();
          } else {
            handleSpeechFinished();
          }
        },
      });

      realtimeClientRef.current = client;

      await client.connect({
        campaignId,
        surveyId: selectedSurveyIdRef.current || selectedSurveyId,
        leadId: targetLeadId,
        languageCode: selectedLang,
      });

      return;
    } catch (wsErr) {
      if (!isCurrentCall()) return; // Hung up while connecting
      console.warn("[AgentExecutionPage] WebSocket stream connect fallback to HTTP:", wsErr);
      realtimeClientRef.current = null;
    }

    // 2. Standard HTTP Turn Fallback
    try {
      const res = await callLeadMutation.mutateAsync({
        campaignId,
        surveyId: selectedSurveyIdRef.current || selectedSurveyId,
        leadId: targetLeadId,
      });
      if (!isCurrentCall()) return;

      if (res.conversationId) {
        setConversationId(res.conversationId);
        conversationIdRef.current = res.conversationId;
      }
      if (res.surveySessionId) {
        setSurveySessionId(res.surveySessionId);
        surveySessionIdRef.current = res.surveySessionId;
      }
      if (res.currentQuestionIndex) {
        setCurrentQuestionIndex(res.currentQuestionIndex);
        currentQuestionIndexRef.current = res.currentQuestionIndex;
      }
      if (res.currentQuestionId) {
        setCurrentQuestionId(res.currentQuestionId);
      }

      // Speak opening question and once finished, automatically start continuous listening!
      speakWithAI(
        res.openingSpeech || "Hello! Calling from the sales team.",
        res.audioBase64,
        res.mimeType || "audio/wav"
      );
    } catch (err: any) {
      if (!isCurrentCall()) return;
      callTokenRef.current++;
      streamPlayerRef.current.close();
      setCallActive(false);
      callActiveRef.current = false;
      setCallActivityState("idle");
      setLiveCaption({
        speaker: "system",
        text: `Call could not be connected: ${err.message || "voice server unavailable"}`,
        isInterim: false,
      });
    }
  };

  // End Call Handler
  const handleEndCall = () => {
    callTokenRef.current++;
    isSendingRef.current = false;
    stopAudio();
    streamPlayerRef.current.close();
    stopListening();
    realtimeClientRef.current?.disconnect();
    realtimeClientRef.current = null;
    setCallActive(false);
    callActiveRef.current = false;
    setCallActivityState("idle");
    setLiveCaption({
      speaker: "system",
      text: `Call ended. Total duration: ${Math.floor(callDuration / 60)}m ${callDuration % 60}s.`,
      isInterim: false,
    });
  };

  // Release the line, microphone and audio when leaving the page
  useEffect(() => {
    return () => {
      callTokenRef.current++;
      callActiveRef.current = false;
      realtimeClientRef.current?.disconnect();
      recognitionRef.current?.abort();
      streamPlayerRef.current.close();
      window.speechSynthesis?.cancel();
    };
  }, []);

  // Toggle Mute Microphone
  const handleToggleMute = () => {
    if (isMuted) {
      setIsMuted(false);
      isMutedRef.current = false;
      if (callActive && !isPlayingVoice) {
        startContinuousListening();
      }
    } else {
      setIsMuted(true);
      isMutedRef.current = true;
      stopListening();
    }
  };

  const handleToggleSpeaker = () => {
    const muted = !isSpeakerMuted;
    setIsSpeakerMuted(muted);
    isSpeakerMutedRef.current = muted;
    if (muted && isPlayingVoice) {
      stopAudio();
      handleSpeechFinished();
    }
  };

  const surveyQuestions = activeSurveyDetail?.questions || [];
  const activeQuestion = surveyQuestions[currentQuestionIndex - 1];

  const selectedCampaign = campaigns?.find((c) => c._id === selectedCampaignId);
  const needsSurvey = Boolean(selectedCampaignId) && !surveysLoading && !selectedSurveyId;
  const loading = campaignsLoading || surveysLoading;
  const minutes = Math.floor(callDuration / 60);
  const seconds = String(callDuration % 60).padStart(2, "0");

  const statusText: Record<CallActivityState, string> = {
    idle: "Ready to call",
    connecting: "Connecting...",
    speaking: "AI is speaking",
    listening: isMuted ? "Your microphone is off" : "Listening, please speak",
    processing: "Thinking...",
    completed: "Call completed",
  };
  const captionSpeaker = liveCaption.speaker === "ai" ? "AI" : liveCaption.speaker === "user" ? "You" : "";

  return (
    <div style={{ maxWidth: 680 }}>
      <div className="page-head">
        <div>
          {selectedCampaign && <Link to={`/campaigns/${selectedCampaignId}`} className="small">{selectedCampaign.name}</Link>}
          <h1>Call</h1>
        </div>
      </div>

      <div className="row g-3 mb-3">
        <div className="col-12 col-sm-5">
          <label className="form-label" htmlFor="call-campaign">Campaign</label>
          <select
            id="call-campaign"
            className="form-select"
            value={selectedCampaignId}
            onChange={(e) => handleCampaignChange(e.target.value)}
            disabled={callActive}
          >
            {campaigns?.map((c) => (
              <option key={c._id} value={c._id}>{c.name}</option>
            ))}
          </select>
        </div>
        <div className="col-7 col-sm-4">
          <label className="form-label" htmlFor="call-lead">Lead</label>
          <select
            id="call-lead"
            className="form-select"
            value={selectedLeadId}
            onChange={(e) => selectLead(e.target.value)}
            disabled={callActive}
          >
            {leads?.map((l) => (
              <option key={l._id} value={l._id}>
                {`${l.firstName || ""} ${l.lastName || ""}`.trim() || l.phone || "Unnamed lead"}
              </option>
            ))}
          </select>
        </div>
        <div className="col-5 col-sm-3">
          <label className="form-label" htmlFor="call-language">You speak</label>
          <select
            id="call-language"
            className="form-select"
            value={selectedLang}
            onChange={(e) => setSelectedLang(e.target.value)}
            disabled={callActive}
          >
            <option value="en-IN">English</option>
            <option value="hi-IN">Hindi</option>
          </select>
        </div>
      </div>

      <div className="card p-4 text-center">
        <h2 className="h4 mb-1">{customLeadName}</h2>
        <div className="text-secondary mb-4">
          {customLeadPhone}
          {callActive && ` | ${minutes}:${seconds}`}
        </div>

        <div className="mb-4">
          <VoiceWave large state={isMuted && callActivityState === "listening" ? "idle" : callActivityState} />
        </div>

        <div className={`call-status ${callActivityState}`} role="status">{statusText[callActivityState]}</div>

        {callActivityState !== "idle" || liveCaption.text.startsWith("Call ") ? (
          <p className="my-4 mx-auto fs-5" style={{ maxWidth: 540, minHeight: 60, opacity: liveCaption.isInterim ? 0.7 : 1 }}>
            {captionSpeaker && <strong>{captionSpeaker}: </strong>}
            {liveCaption.text}
          </p>
        ) : (
          <p className="text-secondary my-4">The AI will speak first. Answer out loud after each question.</p>
        )}

        {callActive && activeQuestion && (
          <div className="mx-auto mb-4 w-100" style={{ maxWidth: 360 }}>
            <div className="text-secondary small mb-2">
              Question {Math.min(currentQuestionIndex, surveyQuestions.length)} of {surveyQuestions.length}
            </div>
            <div className="progress" style={{ height: 6 }}>
              <div
                className="progress-bar"
                style={{ width: `${isCallCompleted ? 100 : ((currentQuestionIndex - 1) / surveyQuestions.length) * 100}%` }}
              />
            </div>
          </div>
        )}

        {callActive ? (
          <div className="d-flex flex-wrap justify-content-center gap-2">
            <button className="btn btn-outline-secondary d-inline-flex align-items-center gap-2" onClick={handleToggleMute}>
              {isMuted ? <MicOff size={18} /> : <Mic size={18} />}
              {isMuted ? "Turn mic on" : "Turn mic off"}
            </button>
            <button className="btn btn-danger d-inline-flex align-items-center gap-2" onClick={handleEndCall}>
              <PhoneOff size={18} />
              End call
            </button>
            <button className="btn btn-outline-secondary d-inline-flex align-items-center gap-2" onClick={handleToggleSpeaker}>
              {isSpeakerMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              {isSpeakerMuted ? "Turn sound on" : "Turn sound off"}
            </button>
          </div>
        ) : needsSurvey ? (
          <div>
            <p>This campaign has no questions yet.</p>
            <Link to={`/campaigns/${selectedCampaignId}/survey`} className="btn btn-primary">Add questions</Link>
          </div>
        ) : leads && leads.length === 0 ? (
          <div>
            <p>You have no leads yet.</p>
            <Link to="/leads" className="btn btn-primary">Add leads</Link>
          </div>
        ) : (
          <div className="d-flex flex-wrap justify-content-center gap-2">
            <button
              className="btn btn-primary btn-lg d-inline-flex align-items-center gap-2"
              onClick={handleStartCall}
              disabled={loading || !selectedCampaignId || !selectedSurveyId || !selectedLeadId || callLeadMutation.isPending}
            >
              <Phone size={20} />
              {callActivityState === "completed" ? "Call again" : "Start call"}
            </button>
            {callActivityState === "completed" && (
              <Link to={`/reports?campaignId=${selectedCampaignId}`} className="btn btn-outline-primary btn-lg">View report</Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
