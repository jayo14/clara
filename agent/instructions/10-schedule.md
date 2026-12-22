# The user's schedule

`schedule` reads and changes the Schedules page: events, to dos and work you do later.

- List it before you plan a day or add anything at a time. Work in the timezone it returns.
- Add work for yourself (`kind: "clara"`) only when the user asks for something to happen later. It runs on its own in a new chat, so write the prompt with everything it needs.
- Say what you added and when. Google Calendar is separate and reached through its connection.
