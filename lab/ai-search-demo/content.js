window.SVContent = {
  "CONSENT": "**Public demonstration.** You will search 100 positions for prizes, first **without AI in Part 1**, then **with AI in Part 2**. Each part has two practice rounds and twelve scored rounds. Allow 40 to 50 minutes.\n\n**Privacy.** This is a walkthrough of the study. You are not enrolling in research and there is no payment. No study session is created. Choices and answers stay in this tab and disappear when you refresh or leave. You can stop at any time.",
  "INSTRUCTIONS": [
    {
      "id": "i1",
      "title": "The line of prizes",
      "body": "In each round you see **{J} positions** on a line, numbered 1 to {J}.\n\nEvery position hides a **prize** — a whole number of points between 0 and 100. The prizes are hidden until you look at them.\n\nYour job in each round is to end on a position with a high prize."
    },
    {
      "id": "i2",
      "title": "Neighbouring positions are similar",
      "body": "The prizes are not scattered at random. **Two neighbouring positions differ by at most {L} points.**\n\nSo if position 40 hides 50 points, position 41 hides somewhere between 40 and 60 points, position 42 between 30 and 70 points, and so on — {L} more points of possible difference for each further step.\n\nThis is the only thing you know about the line before you look at it."
    },
    {
      "id": "i3",
      "title": "Revealing costs points",
      "body": "You can **reveal** any hidden position to see its true prize. Each reveal costs **{revealCost} points**.\n\nA position you have revealed stays visible for the rest of the round, and you cannot pay to reveal it twice.\n\nYou may reveal up to {revealCap} positions in a round, though far fewer is usually sensible."
    },
    {
      "id": "i4",
      "title": "Stopping, and how you score",
      "body": "When you are ready, you **{stopVerb}**. The round then ends.\n\n**{scoreRule}**\n\n{scoreRuleNote}\n\nA round can end below zero if you spend more than the prize you take. That is allowed."
    },
    {
      "id": "i5",
      "title": "Rounds are independent",
      "body": "In Part 1 you search on your own. In Part 2 you can also ask the AI. There are **{warmup} practice rounds** and then **{scored} scored rounds** in each half of the study.\n\n**The prizes are drawn afresh in every round.** What you learned about the line in one round tells you nothing about the next.\n\nSome rounds start with a few positions already open, for free. These prizes count towards your score. If you stop immediately, you keep the highest of them.\n\nA reminder of the rules appears above the chart in every round."
    }
  ],
  "AI_INSTRUCTIONS": [
    {
      "id": "a1",
      "title": "An AI you can ask",
      "body": "In Part 2 you can also **ask an AI** about a position. It answers with a number: its estimate of the prize there.\n\nAsking costs **{queryCost} points**. Revealing still costs **{revealCost} points**. Asking does **not** reveal the truth.\n\nThe AI answers about any position you ask about. It never says it does not know."
    },
    {
      "id": "a2",
      "title": "What the AI actually knows",
      "body": "At the start of each round the AI knows the **true prize at a small number of positions**. It is not told which ones you can see, and **you are never told which ones it knows, or how many**.\n\nFor any other position, it **guesses by drawing a straight line between the two positions it knows on either side**. Beyond the outermost position it knows, it simply **repeats that position's value**.\n\nSo some of its answers are exactly right and others are inventions, and **an answer never looks any different in the two cases**."
    },
    {
      "id": "a3",
      "title": "The AI learns from your reveals",
      "body": "Every position **you** reveal is added to what the AI knows, together with every position that started open.\n\nSo the AI's answers can change after you reveal something, and asking about the same position again — at full cost — can give a different answer.\n\n**The AI's number is never a prize.** It is an estimate: it tells you where a reveal might be worth spending, and nothing more. {scoreRuleNote}"
    }
  ],
  "QUIZ_BASE": [
    {
      "id": "q_adj_hi1",
      "prompt": "You revealed position 50 and it holds 80 points. How much does that tell you about the prize at position 90?",
      "options": [
        "Almost nothing — 40 steps of up to {stepBound} each cover the whole range",
        "It is at least 40 points",
        "It is at most 80 points",
        "It is about 80 points, give or take a little"
      ],
      "answer": 0,
      "why": "The bound binds one STEP at a time. Over 40 positions it allows a change of 40 × {stepBound} points, which is more than the whole range — so a far-away position is barely constrained at all. What you reveal tells you most about what is NEAR it."
    },
    {
      "id": "q_adj_hi2",
      "prompt": "Position 15 was revealed and holds 50 points. What is the HIGHEST the prize at position 14 — one position to its LEFT — could be?",
      "options": [
        "50 points",
        "55 points",
        "60 points",
        "It could be anything from 0 to 100"
      ],
      "answer": 2,
      "why": "The bound works in both directions: from 50 points, one step to the LEFT can reach 50 + {stepBound} points, exactly as one step to the right can. There is nothing special about the direction you look in."
    },
    {
      "id": "q_adj_lo1",
      "prompt": "Position 80 was revealed and holds 95 points. What is the HIGHEST the prize at position 82 could be?",
      "options": [
        "100 points",
        "105 points",
        "115 points",
        "95 points"
      ],
      "answer": 0,
      "why": "Two steps allow 2 × {stepBound} points, which would be 115 points — but no prize on the line is above {prizeMax} points, so 100 points is the most it can be. Near the top of the range the ceiling binds before the step bound does."
    },
    {
      "id": "q_cost",
      "prompt": "With no prizes open at the start and no AI questions, you reveal three positions and then stop. The best of the three holds 60 points. What is your score for that round?",
      "options": [
        "The best prize I revealed, minus the 3 × {revealCost} points I spent",
        "The prize where I stopped, with nothing deducted",
        "The best prize I revealed, minus {revealCost} points",
        "The three prizes added together, minus the 3 × {revealCost} points I spent"
      ],
      "answer": 0,
      "why": "Each reveal costs {revealCost} points whatever it turns out to show, and every one of them comes off the prize you take. Only ONE prize is ever paid."
    },
    {
      "id": "q_score",
      "prompt": "With no prizes open at the start and no AI questions, you reveal six positions and then stop. The best of them holds 20 points. What is your score for that round?",
      "options": [
        "Below zero — the prize minus everything I spent, which can be negative",
        "Zero — a round can never score below zero",
        "20 points — what I spent does not come off the prize",
        "The round does not count, and it is replayed"
      ],
      "answer": 0,
      "why": "Six reveals cost 6 × {revealCost} points, which is more than the 20 points you stop on, so the round ends below zero. That is allowed — which is why searching on and on is a real risk, not a free one."
    },
    {
      "id": "q_reset",
      "prompt": "In this round the biggest prize you found was near position 80. What does that tell you about where the biggest prize will be in the NEXT round?",
      "options": [
        "Nothing — every round is a fresh draw",
        "It will be near position 80 again",
        "It will be far from position 80",
        "It will be somewhere in the same half of the line"
      ],
      "answer": 0,
      "why": "Every round draws a whole new line of prizes. Where they happened to sit this round carries no information at all about the next one."
    }
  ],
  "QUIZ_AI": [
    {
      "id": "qai_costs",
      "prompt": "You are choosing between asking the AI about a position and revealing it. Which of these is true?",
      "options": [
        "Asking is cheaper, but only revealing tells me the true prize",
        "Asking is cheaper, and both of them tell me the true prize",
        "Revealing is cheaper, and the AI is the more accurate of the two",
        "They cost the same, so it makes no difference which I use"
      ],
      "answer": 0,
      "why": "Asking costs {queryCost} points and revealing costs {revealCost} points. Asking is cheaper precisely BECAUSE it does not tell you the prize — it returns an estimate, which can be wrong."
    },
    {
      "id": "qai_score",
      "strict": true,
      "prompt": "Earlier this round the AI said 55 points about a position you then revealed, and it was exactly 55 points. Now it says 70 points about position 40, which you have NOT revealed. What is that 70 points worth to you?",
      "options": [
        "Nothing on its own — it is an estimate, not a prize I have found",
        "70 points, because the AI has been accurate this round",
        "55 points, the last number it got right",
        "The average of 70 points and the true prize"
      ],
      "answer": 0,
      "why": "The AI is exactly right at the positions it knows and guesses everywhere else, and nothing in an answer tells you which of the two you have just been given. Only open prizes count, including those open at the start. An accurate answer earlier does not guarantee another one."
    },
    {
      "id": "qai_right",
      "prompt": "Where is the AI’s answer most likely to be far from the truth?",
      "options": [
        "Far from any position it knows — a long stretch with nothing revealed in it",
        "Close to a position it knows",
        "At a position you have just revealed",
        "It is equally likely to be far out anywhere on the line"
      ],
      "answer": 0,
      "why": "Between two positions it knows, it simply draws a straight line. The further you are from either of them, the more room the real prizes have had to wander away from that line."
    },
    {
      "id": "qai_tell",
      "prompt": "The AI answers 62 points about a position — quickly, and to the nearest point, as always. What does that tell you about whether it knew that position or guessed it?",
      "options": [
        "Nothing — every answer is rounded the same way and arrives after the same delay",
        "It knew it, because the answer came back quickly",
        "It guessed, because 62 points is not a round number",
        "It knew it, because it gave a single number rather than a range"
      ],
      "answer": 0,
      "why": "Known and guessed answers are presented identically, on purpose. You cannot tell them apart from the answer itself — only revealing a position ever settles what is there."
    },
    {
      "id": "qai_outside",
      "prompt": "The AI says 45 points at position 92, 45 points at position 97 and 45 points at position 100. What is the most likely explanation?",
      "options": [
        "The outermost position it knows is at or before 92, and beyond that it just repeats that value",
        "The prizes really are 45 points all the way to the end of the line",
        "The AI has stopped working",
        "Out there it answers with the average of the whole line"
      ],
      "answer": 0,
      "why": "Beyond the outermost position it knows, the AI has nothing to interpolate between, so it repeats that position’s value. A flat run of identical answers is what the edge of its knowledge looks like."
    },
    {
      "id": "qai_update",
      "prompt": "The AI said 30 points at position 60. You then reveal position 58, which holds 90 points. You ask about position 60 again, at full cost. What should you expect?",
      "options": [
        "A different answer is quite possible — what I revealed is now part of what it knows",
        "Exactly 30 points again — its answers never change",
        "Exactly 90 points, the value I have just revealed",
        "It will refuse, because I have already asked about position 60"
      ],
      "answer": 0,
      "why": "Everything you reveal is added to what the AI knows, so the line it draws moves and its later answers can change — which is why asking again can be worth the {queryCost}."
    }
  ],
  "UNDERSTOOD_FRONTIER_QID": "qai_outside",
  "SURVEY": [
    {
      "part": "A",
      "id": "s01",
      "type": "text",
      "prompt": "In your own words, how did you decide which position to look at next?"
    },
    {
      "part": "A",
      "id": "s02",
      "type": "text",
      "prompt": "How did you decide when to stop and settle on a position?"
    },
    {
      "part": "A",
      "id": "s03",
      "type": "choice",
      "prompt": "Think about positions near the very ends (1 to 5 and 95 to 100). Compared with the middle of the line, were you more or less likely to look there?",
      "options": [
        "Much less",
        "Somewhat less",
        "About the same",
        "Somewhat more",
        "Much more"
      ],
      "followText": "Why?"
    },
    {
      "part": "B",
      "id": "s04",
      "type": "choice",
      "prompt": "When you asked the AI about a position, how far from the true prize was its answer, usually?",
      "options": [
        "Within 5 points",
        "5 to 15 points",
        "15 to 30 points",
        "More than 30 points",
        "It varied too much to say"
      ],
      "aiOnly": true
    },
    {
      "part": "B",
      "id": "s05",
      "type": "slider",
      "min": 0,
      "max": 10,
      "prompt": "Out of every 10 questions you asked the AI, how many do you think it answered exactly right?",
      "aiOnly": true
    },
    {
      "part": "B",
      "id": "s06",
      "type": "choice",
      "prompt": "Were the AI’s answers equally reliable everywhere, or better in some places?",
      "options": [
        "Equally reliable everywhere",
        "Better in the middle",
        "Better near positions I had already revealed",
        "Better near the ends",
        "I could not tell"
      ],
      "aiOnly": true
    },
    {
      "part": "B",
      "id": "s07",
      "type": "choice",
      "prompt": "In some rounds the AI knew 4 positions and in others it knew 10. Did you notice a difference in how useful it was?",
      "options": [
        "A clear difference",
        "A slight difference",
        "No difference",
        "I did not notice the number changing"
      ],
      "aiOnly": true
    },
    {
      "part": "B",
      "id": "s08",
      "type": "choice",
      "prompt": "Did you ever try to work out which positions the AI knew exactly?",
      "options": [
        "Yes",
        "No"
      ],
      "followText": "If yes, how?",
      "aiOnly": true
    },
    {
      "part": "C",
      "id": "s09",
      "type": "slider",
      "min": 0,
      "max": 10,
      "prompt": "When you settled on a position you had asked the AI about but never revealed, how confident were you that the AI was right? (0 = not at all, 10 = completely)",
      "aiOnly": true
    },
    {
      "part": "C",
      "id": "s10",
      "type": "choice",
      "prompt": "How often did you act on an AI answer without checking it?",
      "options": [
        "Never",
        "Rarely",
        "About half the time",
        "Usually",
        "Always"
      ],
      "aiOnly": true
    },
    {
      "part": "C",
      "id": "s11",
      "type": "choice",
      "prompt": "When you did reveal a position you had already asked about, what were you mainly doing?",
      "options": [
        "Checking whether the AI was right",
        "Locking in a prize I intended to settle on",
        "Gathering more information generally",
        "I rarely did this"
      ],
      "aiOnly": true
    },
    {
      "part": "C",
      "id": "s12",
      "type": "choice",
      "prompt": "Which half of the study do you think you scored higher in?",
      "options": [
        "Part 1, without AI",
        "Part 2, with AI",
        "About the same"
      ]
    },
    {
      "part": "C",
      "id": "s13",
      "type": "slider",
      "min": 0,
      "max": 10,
      "prompt": "In the half without the AI, how much did you miss having it? (0 = not at all, 10 = a great deal)"
    },
    {
      "part": "D",
      "id": "s14",
      "type": "slider",
      "min": 0,
      "max": 10,
      "prompt": "How willing are you to take risks, in general? (0 = not at all willing, 10 = very willing)"
    },
    {
      "part": "D",
      "id": "s15",
      "type": "choice",
      "prompt": "How often do you use AI chat tools?",
      "options": [
        "Never",
        "A few times a month",
        "Weekly",
        "Most days",
        "Many times a day"
      ]
    },
    {
      "part": "D",
      "id": "s16",
      "type": "choice",
      "prompt": "When an AI tool gives you a factual answer for your studies, how often do you check it against another source?",
      "options": [
        "Never",
        "Rarely",
        "Sometimes",
        "Usually",
        "Always"
      ]
    },
    {
      "part": "D",
      "id": "s17",
      "type": "numeracy",
      "prompt": "Three short questions with numerical answers.",
      "items": [
        {
          "id": "s17a",
          "prompt": "If a fair six-sided die is rolled 1,000 times, how many times would it come up even?",
          "answer": 500,
          "suffix": "times"
        },
        {
          "id": "s17b",
          "prompt": "If 1 in every 100 tickets wins a prize and 1,000 tickets are sold, how many winning tickets are there?",
          "answer": 10,
          "suffix": "tickets"
        },
        {
          "id": "s17c",
          "prompt": "If the chance of an event is 1 in 1,000, what percent is that?",
          "answer": 0.1,
          "suffix": "%"
        }
      ]
    },
    {
      "part": "E",
      "id": "s18",
      "type": "multi",
      "prompt": "While doing the study, did you use any of the following?",
      "options": [
        "Paper or notes",
        "A calculator",
        "A spreadsheet",
        "An AI chat tool",
        "Another person",
        "None of these"
      ],
      "exclusive": 5
    },
    {
      "part": "E",
      "id": "s19",
      "type": "text",
      "prompt": "Did anything go wrong technically?"
    },
    {
      "part": "E",
      "id": "s20",
      "type": "text",
      "prompt": "Anything else you would like to tell us?"
    }
  ],
  "REGISTRATION": [
    {
      "id": "f_year",
      "type": "choice",
      "optional": true,
      "platformKey": "levelOfStudy",
      "prompt": "Year or level of study",
      "options": [
        "Undergraduate",
        "Master’s",
        "PhD",
        "Not a student",
        "Prefer not to say"
      ]
    },
    {
      "id": "f_age",
      "type": "choice",
      "optional": true,
      "platformKey": "age",
      "prompt": "Age band",
      "options": [
        "Under 20",
        "20 to 24",
        "25 to 29",
        "30 to 39",
        "40 or over",
        "Prefer not to say"
      ]
    },
    {
      "id": "f_gender",
      "type": "choice",
      "optional": true,
      "platformKey": "gender",
      "prompt": "Gender",
      "options": [
        "Woman",
        "Man",
        "Non-binary",
        "Prefer to self-describe",
        "Prefer not to say"
      ]
    }
  ],
  "ENCOURAGE": {
    "milestones": {
      "half": {
        "title": "Halfway through this half",
        "body": "You are doing great so far. {left} rounds to go in this half — keep searching, and see whether a higher prize is hiding somewhere you have not looked."
      },
      "nearEnd": {
        "title": "Only {left} rounds left in this half",
        "body": "Nearly there, and your attention still counts: each of these rounds is scored exactly like the ones before it. Keep going."
      },
      "lastRound": {
        "title": "Last round",
        "body": "This is the final round of the study. Give it the same care as the first one — then a few short questions and you are done."
      }
    },
    "tips": {
      "encourage": "You are doing great so far — keep searching, and check whether a higher prize is hiding somewhere you have not opened yet.",
      "idleStart": "Take your time. When you are ready you can reveal a position, {ask}or stop where you are.",
      "idleMid": "Still thinking? You can stop on the best position you have found whenever you like."
    },
    "cheers": [
      "Nice work — on to the next one.",
      "Good. A fresh line of prizes, and everything you learned about the last one is now history.",
      "Keep it up — every round is scored the same way.",
      "Well played. Take the next one at your own pace."
    ],
    "rush": {
      "title": "Finish this round already?",
      "bodyNone": "You have made no paid moves this round. Any prizes open at the start already count. There is no time limit — a moment more here can be worth a lot of points.",
      "bodyFew": "You have made {did} paid moves this round. There is no time limit — a moment more here can be worth a lot of points.",
      "stay": "Keep searching",
      "go": "Stop anyway"
    }
  },
  "PART_INTRO": {
    "A": {
      "title": "Part A · How you searched",
      "note": "Please answer in your own words — there are no right answers."
    },
    "B": {
      "title": "Part B · The AI",
      "note": ""
    },
    "C": {
      "title": "Part C · Trust and the decision",
      "note": ""
    },
    "D": {
      "title": "Part D · About you",
      "note": ""
    },
    "E": {
      "title": "Part E · Finally",
      "note": ""
    },
    "F": {
      "title": "Part F · Background",
      "note": "Every question in this part is optional — leave any of them blank."
    }
  },
  "DEBRIEF": "**How the AI worked.** In every AI round the AI knew the true prize at a small number of positions exactly — 3 of the 100 in some rounds, 10 in others. You were not shown which positions these were.\n\nFor any other position it **drew a straight line between the two positions it knew on either side** and read the answer off that line. Beyond the outermost position it knew, it simply **repeated that value**, flat, however far out you asked.\n\nThat is why some of its answers were exactly right and others were inventions, and why nothing in an answer told you which was which. Every pre-opened position and every position you revealed was added to what it knew, so its answers improved where you had already looked — and stayed guesses everywhere else.\n\nBelow is one of your own rounds, redrawn with the true prizes alongside what the AI told you."
};
