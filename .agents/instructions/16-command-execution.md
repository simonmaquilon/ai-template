# Command Execution

Read before running a check, a long command, a background process, or a command the client settings exempt from the sandbox.

- Run checks and long commands so that only their outcome enters the context: keep their full output in a file under `.temp/`, except for a sandbox-exempt command, or in the log a repository script writes, read its summary and the failing part, and prefer a repository script or a check that prints one line per result.
- Run a command the client settings exempt from the sandbox alone, in the exact form its exemption declares, never redirected, piped, chained, or prefixed, because any other form can confine it.
- Treat a sandbox-exempt command as blocked only after running it that way, reading its output from the background task's output or from its script's log.
- Start a background process, such as a server, a log follower, or a watcher, only with a timeout or a stop the task controls, and stop every one you started before reporting, above all any that cannot end on its own.
- Give every wait, in the foreground or the background, a time limit, and make it end as well when the process it watches exits, never only when an expected pattern appears in its output.
- Stop a wait before rerunning or abandoning the run it watches, so that it cannot report on a run that no longer applies.
- Before a report or a final message, confirm that no process you started is alive, wait loops included, finding those loops by the session's task directory, its output directory, or `.temp/` in their command, and state it in the report; a listing of ports, test processes, or run locks never shows a wait.
- An empty process listing a sandbox can blank is no result: there, stop each process you started by the handle that started it, and report that as the confirmation.
- A command the environment blocked never ran: name the restriction and the coverage it left open, and propose a durable sandbox exemption instead of working around it.
