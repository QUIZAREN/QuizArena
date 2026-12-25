# QuizArena UML Diagrams
 
This document describes how a student takes a quiz on QuizArena, using two UML diagrams:
 
1. **Sequence diagram:** the messages exchanged, in order, between the student and the system.
2. **State diagram:** the states a quiz attempt goes through.
 
---
 
## 1. Sequence Diagram: Student Takes a Quiz
 
![Sequence diagram of a student selecting, starting and submitting a quiz](diagrams/sequence-diagram.png)
 
### Participants
 
| Participant | Role |
|---|---|
| Student (actor) | Selects a quiz, starts it and submits answers |
| Frontend | Displays the quiz and countdown, sends requests to the backend |
| Backend | Applies the business rules: question selection, deadline check, scoring |
| Database | Stores quizzes, questions, attempts, answers and scores |
 
### Phase 1: Selecting a quiz (steps 1 to 5)
 
The student selects a quiz. The frontend calls `GET /quizzes/{id}`, and the backend fetches the quiz details from the database. The quiz information is returned **without the answers**.
 
### Phase 2: Starting the attempt (steps 6 to 14)
 
1. The student clicks **Start Quiz**, and the frontend calls `POST /attempts/start`.
2. The backend verifies the student and the quiz, then retrieves the question bank.
3. It randomly selects the questions.
4. It records `started_at` using the **server time**.
5. It saves the attempt with its assigned questions.
6. It returns the attempt ID, the questions (without correct answers) and the expiration time.
7. The frontend displays the questions and a countdown.
 
### Phase 3: Submitting answers (steps 15 to 18)
 
The student submits the answers through `POST /attempts/{id}/submit`. The backend loads the attempt, the assigned questions and the correct answers. The correct answers stay on the server.
 
### Phase 4: Server-side deadline check (steps 19 to 25)
 
The `ALT` block shows two alternative outcomes:
 
| Condition | Behaviour |
|---|---|
| **Time exceeded** | The attempt is marked `EXPIRED` and the submission is rejected |
| **Valid submission** | The backend calculates the weighted score, saves the answers and score, marks the attempt `GRADED`, and the result is displayed to the student |
 
### Security choices
 
- Correct answers are never sent to the frontend while the attempt is being taken.
- The deadline is checked by the server, so changing the browser clock or countdown does not extend the time.
- The score is calculated by the backend, not by the browser.
 
---
 
## 2. State Diagram: Life Cycle of a Quiz Attempt
 
![State diagram of a quiz attempt](diagrams/state-diagram.png)
 
### States
 
| State | Meaning |
|---|---|
| Not started | The student has not yet started the quiz |
| In progress | The attempt is open and the timer is running |
| Submitted | The answers were submitted before the deadline |
| Expired | The deadline passed before a valid submission |
| Graded | A score has been assigned (final state) |
 
### Transitions
 
| From | To | Trigger or action |
|---|---|---|
| Initial node | Not started | Initialisation |
| Not started | In progress | Start quiz |
| In progress | Submitted | Submit before deadline |
| In progress | Expired | Deadline exceeded |
| Submitted | Graded | Calculate score |
| Expired | Graded | Apply expiration policy |
| Graded | Final node | End of the attempt |
 
An attempt follows one of two paths after **In progress**: it is either submitted in time or it expires. Both paths end in **Graded**.
 