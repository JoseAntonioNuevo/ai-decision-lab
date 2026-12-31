# Running the demo on stage

Before the session, extract the offline ZIP and open index.html. Use a wide viewport and test the venue’s screen size. Stage view removes the masthead and footer. Use browser full screen for more space. The examples require no Wi-Fi.

| Key | Action |
| --- | --- |
| 1 through 5 | Go to an experiment |
| A, B or X | Vote in You vs AI |
| Left or right arrow | Previous or next experiment |
| S | Toggle stage view |
| Escape | Close shortcut help or exit stage view |

Shortcuts are ignored in form inputs. Disable them through Keyboard shortcuts if needed. Refresh to restore the initial model and case.

## The two-minute opening

1. Open **You vs AI** on Qwen3.5 9B, case 06. Ask the room for a show of hands. The input needs 80k tokens. Endpoint A only takes 79k. B accepts 82k.
2. Choose B. The recorded answer contains B inside an object with the key “answer”. The one-letter parser rejected it.
3. Open **Fix the Prompt**. Reveal the identical retry, then choose **Short prefix**. The response is now X. It passes the parser but misses the only eligible endpoint.
4. Choose **Name the subject**. This time the reply is B. Reveal the aggregate numbers. This case was selected after observing the results. The short prefix was a later control.

## The rest of the session

- Show that four other configurations did not exhibit the same rejection pattern. Keep latency, extra calls and cost assumptions explicit.
- If time permits, press 3 and swap the order, then swap the labels. Three models tied at one third in one condition because a fixed answer scores one third on that balanced set. Press 4 for the full denominators.
- Press 5 and switch from a low error cost to a high one. The recommendation compares only the four model policies and manual review. The exact rule is a separate baseline. It already solves this task because all constraints are known.
- Close with the practical question: who owns each requirement, and what would the application do with the answer?

No audience responses are collected or counted. Use the venue’s normal accessibility and recording arrangements.
