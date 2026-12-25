# Создание клиента MCP

> Начните создавать собственный клиент, который может интегрироваться со всеми серверами MCP.

В этом руководстве вы узнаете, как создать клиент чат-бота на базе LLM, который подключается к серверам MCP.

Прежде чем приступить к работе, полезно изучить наше руководство [Создание сервера MCP](https://modelcontextprotocol.io/docs/2026-07-28/develop/build-server.md), чтобы вы могли понять, как взаимодействуют клиенты и серверы.

> [tab] Python
>
> [Полный код этого руководства можно найти здесь.](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/mcp-client-python)
>
> ## Системные требования
>
> Перед началом убедитесь, что ваша система соответствует этим требованиям:
>
> * компьютер с macOS, Windows или Linux
> * Установлена последняя версия Python
> * Установлена последняя версия `uv`.
> * Вы должны использовать [Python MCP SDK](https://github.com/modelcontextprotocol/python-sdk) 2.0.0 или выше (см. [документацию SDK](https://py.sdk.modelcontextprotocol.io/))
>
> ## Настройка среды
>
> Сначала создайте новый проект Python с помощью `uv`:
>
> ```bash macOS/Linux theme={null}
> # Create project directory
> uv init mcp-client
> cd mcp-client
>
> # Create virtual environment
> uv venv
>
> # Activate virtual environment
> source .venv/bin/activate
>
> # Install required packages
> uv add mcp anthropic python-dotenv
>
> # Remove boilerplate files
> rm main.py
>
> # Create our main file
> touch client.py
> ```
>
> ```powershell Windows theme={null}
> # Create project directory
> uv init mcp-client
> cd mcp-client
>
> # Create virtual environment
> uv venv
>
> # Activate virtual environment
> .venv\Scripts\activate
>
> # Install required packages
> uv add mcp anthropic python-dotenv
>
> # Remove boilerplate files
> del main.py
>
> # Create our main file
> new-item client.py
> ```
>
> ## Настройка ключа API
>
> Вам понадобится ключ Anthropic API из [Anthropic Console](https://console.anthropic.com/settings/keys).
>
> Создайте файл `.env` для его хранения:
>
> ```bash theme={null}
> echo "ANTHROPIC_API_KEY=your-api-key-goes-here" > .env
> ```
>
> Добавьте `.env` к вашему `.gitignore`:
>
> ```bash theme={null}
> echo ".env" >> .gitignore
> ```
>
> > [!WARNING]
> >
> > Обеспечьте безопасность вашего `ANTHROPIC_API_KEY`!
>
> ## Создание клиента
>
> ### Импорт и настройка
>
> Во-первых, давайте настроим импорт и остальные части общих файлов:
>
> ```python theme={null}
> import asyncio
> import sys
>
> from mcp import Client, StdioServerParameters
> from mcp.client.stdio import stdio_client
> from mcp_types import TextContent
>
> from anthropic import Anthropic
> from dotenv import load_dotenv
>
> load_dotenv()  # load environment variables from .env
>
> MODEL = "claude-haiku-5-5"
> # The model thinks adaptively unless told otherwise, and max_tokens caps thinking
> # plus the reply, so leave room for both.
> MAX_TOKENS = 10000
> MAX_TOOL_TURNS = 10
> anthropic = Anthropic()
> ```
>
> `Client` — это единственный объект, через который ваша программа взаимодействует с сервером. Перечисление инструментов, вызов одного из них, чтение ресурса: каждый из них является его методом.
>
> ### Управление подключениями к серверу
>
> Далее разберемся, какой процесс запускать для данного серверного скрипта:
>
> ```python theme={null}
> def server_params(server_script_path: str) -> StdioServerParameters:
>     """Describe the subprocess that runs an MCP server
>
>     Args:
>         server_script_path: Path to the server script (.py or .js)
>     """
>     if server_script_path.endswith(".py"):
>         command = "python"
>     elif server_script_path.endswith(".js"):
>         command = "node"
>     else:
>         raise ValueError("Server script must be a .py or .js file")
>
>     return StdioServerParameters(command=command, args=[server_script_path])
> ```
>
> `StdioServerParameters` — это конфигурация, а не соединение. `stdio_client()` превращает его в транспорт stdio, а `Client` открывает этот транспорт, когда вы входите в его блок `async with`. Мы сделаем и то, и другое в `main()`.
>
> ### Логика обработки запросов
>
> Теперь давайте добавим основные функции для обработки запросов и обработки вызовов инструментов:
>
> ```python theme={null}
> async def process_query(client: Client, query: str) -> str:
>     """Process a query using Claude and available tools"""
>     messages = [
>         {
>             "role": "user",
>             "content": query
>         }
>     ]
>
>     tool_list = await client.list_tools()
>     available_tools = [{
>         "name": tool.name,
>         "description": tool.description,
>         "input_schema": tool.input_schema
>     } for tool in tool_list.tools]
>
>     final_text = []
>
>     # Initial Claude API call
>     response = anthropic.messages.create(
>         model=MODEL,
>         max_tokens=MAX_TOKENS,
>         messages=messages,
>         tools=available_tools
>     )
>
>     for _ in range(MAX_TOOL_TURNS):
>         # Process response and collect tool calls
>         tool_uses = []
>         for content in response.content:
>             if content.type == 'text':
>                 final_text.append(content.text)
>             elif content.type == 'tool_use':
>                 tool_uses.append(content)
>
>         if not tool_uses:
>             return "\n".join(final_text)
>
>         tool_results = []
>         for tool_use in tool_uses:
>             # Execute tool call
>             result = await client.call_tool(tool_use.name, tool_use.input)
>             final_text.append(f"[Calling tool {tool_use.name} with args {tool_use.input}]")
>
>             tool_results.append({
>                 "type": "tool_result",
>                 "tool_use_id": tool_use.id,
>                 "content": "\n".join(
>                     block.text
>                     for block in result.content
>                     if isinstance(block, TextContent)
>                 ),
>                 "is_error": result.is_error
>             })
>
>         # Replay the assistant turn as returned, then answer all of its
>         # tool calls in a single user message
>         messages.append({"role": "assistant", "content": response.content})
>         messages.append({"role": "user", "content": tool_results})
>
>         # Get next response from Claude
>         response = anthropic.messages.create(
>             model=MODEL,
>             max_tokens=MAX_TOKENS,
>             messages=messages,
>             tools=available_tools
>         )
>
>     # The turn cap was hit. Keep the last response's text. If it asked for
>     # more tools, say they were not run.
>     final_text.extend(content.text for content in response.content if content.type == 'text')
>     if any(content.type == 'tool_use' for content in response.content):
>         final_text.append(f"[Stopped after {MAX_TOOL_TURNS} tool-use turns]")
>     return "\n".join(final_text)
> ```
>
> `call_tool` возвращает `CallToolResult`. Его `content` представляет собой список блоков, поэтому перед чтением `.text` мы сужаем его до `TextContent`. Инструмент, который вызывает, не поднимает здесь: он отвечает с установленным `is_error`, и передача этого флага позволяет Claude прочитать сообщение и попробовать что-то еще.
>
> Каждый ход воспроизводит сообщение помощника точно так, как его вернул Claude, включая блоки мышления, и отвечает на каждый блок `tool_use` этого хода в одном пользовательском сообщении. API сообщений отклоняет разговор, в котором эти двое не совпадают. `tools` выполняется при каждом вызове, поэтому Claude может продолжать вызывать инструменты, и цикл выполняется до тех пор, пока Claude не ответит без вызова или не будет достигнут `MAX_TOOL_TURNS`, после чего клиент сообщает, что он остановился.
>
> ### Интерфейс интерактивного чата
>
> Теперь добавим цикл чата:
>
> ```python theme={null}
> async def chat_loop(client: Client) -> None:
>     """Run an interactive chat loop"""
>     print("\nMCP Client Started!")
>     print("Type your queries or 'quit' to exit.")
>
>     while True:
>         try:
>             query = (await asyncio.to_thread(input, "\nQuery: ")).strip()
>         except EOFError:
>             break
>
>         if query.lower() == 'quit':
>             break
>
>         try:
>             response = await process_query(client, query)
>             print("\n" + response)
>         except Exception as e:
>             print(f"\nError: {e}")
> ```
>
> `input()` блокируется, поэтому он выполняется в рабочем потоке. Это позволяет циклу событий оставаться свободным для обслуживания соединения во время ввода.
>
> ### Основная точка входа
>
> Наконец, мы добавим основную логику выполнения:
>
> ```python theme={null}
> async def main() -> None:
>     if len(sys.argv) < 2:
>         print("Usage: uv run client.py <path_to_server_script>")
>         sys.exit(1)
>
>     async with Client(stdio_client(server_params(sys.argv[1]))) as client:
>         tool_list = await client.list_tools()
>         tool_names = [tool.name for tool in tool_list.tools]
>         print("\nConnected to server with tools:", tool_names)
>
>         await chat_loop(client)
>
>
> if __name__ == "__main__":
>     asyncio.run(main())
> ```
>
> Этот `async with` — это весь жизненный цикл соединения. Ввод в него запускает сервер и согласовывает с ним версию протокола; оставление его отключается и завершает подпроцесс. Руками закрывать нечего.
>
> Полный файл `client.py` можно найти [здесь](https://github.com/modelcontextprotocol/quickstart-resources/blob/main/mcp-client-python/client.py).
>
> ## Объяснение ключевых компонентов
>
> ### 1. Инициализация клиента
>
> * Один `Client` несет соединение, а `async with` — весь его жизненный цикл.
> * Нет пары подключения/закрытия для вызова, и потом нечего очищать
> * Настраивает клиент Anthropic для взаимодействия с Claude.
>
> ### 2. Подключение к серверу
>
> * Поддерживает серверы Python и Node.js.
> * Проверяет тип сценария сервера.
> * Запускает сервер как подпроцесс и обращается к нему через stdio.
> * Перечисляет доступные инструменты после открытия соединения.
>
> ### 3. Обработка запросов
>
> * Начинает новый диалог для каждого запроса.
> * Обрабатывает ответы Claude и вызовы инструментов.
> * Выполняет каждый вызов инструмента за ход, а затем отвечает на все вызовы в одном сообщении.
> * Продолжает цикл, пока Claude запрашивает инструменты, до `MAX_TOOL_TURNS`
> * Объединяет результаты в последовательный ответ
>
> ### 4. Интерактивный интерфейс
>
> * Предоставляет простой интерфейс командной строки.
> * Обрабатывает ввод пользователя и отображает ответы.
> * Включает базовую обработку ошибок.
> * Позволяет плавный выход.
>
> ### 5. Управление ресурсами
>
> * Выход из блока `async with` приводит к отключению и остановке подпроцесса сервера.
> * Сообщается об ошибке запроса без завершения сеанса
> * При вводе `quit` или закрытии стандартного ввода происходит чистый выход.
>
> ## Общие точки настройки
>
> 1. **Обращение с инструментом**
>    * Измените `process_query()` для работы с определенными типами инструментов.
>    * Отрегулируйте `MAX_TOOL_TURNS`, чтобы разрешить большее или меньшее количество вызовов инструментов на каждый запрос.
>    * Добавлена пользовательская обработка ошибок для вызовов инструментов.
>    * Внедрить форматирование ответа для конкретного инструмента.
> 2. **Обработка ответов**
>    * Настройте форматирование результатов инструмента.
>    * Добавить фильтрацию или преобразование ответов
>    * Внедрить пользовательское ведение журнала.
> 3. **Пользовательский интерфейс**
>    * Добавьте графический интерфейс или веб-интерфейс.
>    * Реализовать расширенный вывод на консоль.
>    * Добавить историю команд или автозаполнение
>
> ## Запуск клиента
>
> Чтобы запустить клиент с любым сервером MCP:
>
> ```bash theme={null}
> uv run client.py path/to/server.py # python server
> uv run client.py path/to/build/index.js # node server
> ```
>
> > [!NOTE]
> >
> > Если вы продолжаете [учебник по погоде из краткого руководства по серверу](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/weather-server-python), ваша команда может выглядеть примерно так: `uv run client.py .../quickstart-resources/weather-server-python/weather.py`
>
> Клиент:
>
> 1. Подключиться к указанному серверу
> 2. Список доступных инструментов
> 3. Начните сеанс интерактивного чата, где вы сможете:
>    * Введите запросы
>    * См. исполнения инструмента
>    * Получить ответы от Claude
>
> Вот пример того, как это должно выглядеть при подключении к погодному серверу из краткого руководства по серверу:
>
> ![](https://mintcdn.com/mcp/4ZXF1PrDkEaJvXpn/images/client-claude-cli-python.png?fit=max\&auto=format\&n=4ZXF1PrDkEaJvXpn\&q=85\&s=686d6e0ae7c54f807827db111eaed7d4)
>
> ## Как это работает
>
> Когда вы отправляете запрос:
>
> 1. Клиент получает список доступных инструментов с сервера.
> 2. Ваш запрос отправляется Claude вместе с описаниями инструментов.
> 3. Claude решает, какие инструменты (если есть) использовать
> 4. Клиент выполняет любые запрошенные вызовы инструментов через сервер.
> 5. Результаты отправляются обратно Claude, и шаги с 3 по 5 повторяются, пока Claude продолжает запрашивать инструменты, вплоть до `MAX_TOOL_TURNS`.
> 6. Claude обеспечивает ответ на естественном языке
> 7. Вам будет показан ответ
>
> ## Лучшие практики
>
> 1. **Обработка ошибок**
>    * Проверьте `result.is_error` вместо того, чтобы ожидать, что неисправный инструмент поднимет
>    * Сохраняйте цикл инструмента ограниченным, чтобы запрос, который никогда не завершается, все равно возвращался.
>    * Предоставлять осмысленные сообщения об ошибках.
>    * Грамотное решение проблем с подключением
> 2. **Управление ресурсами**
>    * Разрешить блоку `async with` владеть соединением.
>    * Держите его открытым до тех пор, пока вам нужен сервер.
>    * Обработка отключений сервера
> 3. **Безопасность**
>    * Надежное хранение ключей API в `.env`
>    * Проверка ответов сервера
>    * Будьте осторожны с разрешениями для инструментов.
> 4. **Имена инструментов**
>    * Имена инструментов можно проверить по [формату из спецификации](https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md#tool-names)
>    * Если имя инструмента соответствует указанному формату, оно не должно пройти проверку клиентом MCP.
>
> ## Устранение неполадок
>
> ### Проблемы с путем к серверу
>
> * Дважды проверьте правильность пути к скрипту вашего сервера.
> * Используйте абсолютный путь, если относительный путь не работает.
> * Для пользователей Windows обязательно используйте в пути косую черту (/) или экранированную обратную косую черту (\\).
> * Убедитесь, что файл сервера имеет правильное расширение (.py для Python или .js для Node.js).
>
> Пример правильного использования пути:
>
> ```bash theme={null}
> # Relative path
> uv run client.py ./server/weather.py
>
> # Absolute path
> uv run client.py /Users/username/projects/mcp-server/weather.py
>
> # Windows path (either format works)
> uv run client.py C:/projects/mcp-server/weather.py
> uv run client.py C:\\projects\\mcp-server\\weather.py
> ```
>
> ### Время ответа
>
> * Возвращение первого ответа может занять до 30 секунд.
> * Это нормально и происходит, когда:
>   * Сервер инициализируется.
>   * Claude обрабатывает запрос
>   * Инструменты выполняются
> * Последующие ответы обычно выполняются быстрее.
> * Не прерывайте процесс в течение этого начального периода ожидания.
>
> ### Распространенные сообщения об ошибках
>
> Если вы видите:
>
> * `FileNotFoundError`: убедитесь, что команда (`python`, `node`) доступна.
> * `Connection closed`: проверьте путь к серверу и запустите команду сервера напрямую, чтобы проверить, запускается ли она.
> * `Tool execution failed`: убедитесь, что установлены необходимые переменные среды инструмента.
> * `Timeout error`: рассмотрите возможность повышения `read_timeout_seconds` на `Client`.

> [tab] TypeScript
>
> [Полный код этого руководства можно найти здесь.](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/mcp-client-typescript)
>
> ## Системные требования
>
> Перед началом убедитесь, что ваша система соответствует этим требованиям:
>
> * компьютер с macOS, Windows или Linux
> * Установлен Node.js 20 или выше
> * Установлена последняя версия `npm`.
> * Антропный API-ключ (Claude)
>
> ## Настройка среды
>
> Для начала давайте создадим и настроим наш проект:
>
> ```bash macOS/Linux theme={null}
> # Create project directory
> mkdir mcp-client-typescript
> cd mcp-client-typescript
>
> # Initialize npm project
> npm init -y
>
> # Install dependencies
> npm install @anthropic-ai/sdk @modelcontextprotocol/client dotenv
>
> # Install dev dependencies
> npm install -D @types/node typescript
>
> # Create source file
> touch index.ts
> ```
>
> ```powershell Windows theme={null}
> # Create project directory
> md mcp-client-typescript
> cd mcp-client-typescript
>
> # Initialize npm project
> npm init -y
>
> # Install dependencies
> npm install @anthropic-ai/sdk @modelcontextprotocol/client dotenv
>
> # Install dev dependencies
> npm install -D @types/node typescript
>
> # Create source file
> new-item index.ts
> ```
>
> Обновите свой `package.json`, чтобы установить `type: "module"` и скрипт сборки:
>
> ```json package.json theme={null}
> {
>   "type": "module",
>   "scripts": {
>     "build": "tsc && node -e \"require('fs').chmodSync('build/index.js', '755')\""
>   }
> }
> ```
>
> Создайте `tsconfig.json` в корне вашего проекта:
>
> ```json tsconfig.json theme={null}
> {
>   "compilerOptions": {
>     "target": "ES2022",
>     "module": "Node16",
>     "moduleResolution": "Node16",
>     "types": ["node"],
>     "outDir": "./build",
>     "rootDir": "./",
>     "strict": true,
>     "esModuleInterop": true,
>     "skipLibCheck": true,
>     "forceConsistentCasingInFileNames": true
>   },
>   "include": ["index.ts"],
>   "exclude": ["node_modules"]
> }
> ```
>
> ## Настройка ключа API
>
> Вам понадобится ключ Anthropic API из [Anthropic Console](https://console.anthropic.com/settings/keys).
>
> Создайте файл `.env` для его хранения:
>
> ```bash theme={null}
> echo "ANTHROPIC_API_KEY=<your key here>" > .env
> ```
>
> Добавьте `.env` к вашему `.gitignore`:
>
> ```bash theme={null}
> echo ".env" >> .gitignore
> ```
>
> > [!WARNING]
> >
> > Обеспечьте безопасность вашего `ANTHROPIC_API_KEY`!
>
> ## Создание клиента
>
> ### Базовая структура клиента
>
> Сначала давайте настроим импорт и создадим базовый клиентский класс в `index.ts`:
>
> ```typescript theme={null}
> import { Anthropic } from "@anthropic-ai/sdk";
> import {
>   ContentBlockParam,
>   MessageParam,
>   Tool,
>   ToolResultBlockParam,
>   ToolUseBlock,
> } from "@anthropic-ai/sdk/resources/messages/messages.mjs";
> import { Client } from "@modelcontextprotocol/client";
> import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
> import readline from "readline/promises";
> import dotenv from "dotenv";
>
> dotenv.config();
>
> const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
> if (!ANTHROPIC_API_KEY) {
>   throw new Error("ANTHROPIC_API_KEY is not set");
> }
>
> const MODEL = "claude-haiku-5-5";
> // The model thinks adaptively unless told otherwise, and max_tokens caps
> // thinking plus the reply, so leave room for both.
> const MAX_TOKENS = 10000;
> const MAX_TOOL_TURNS = 10;
>
> class MCPClient {
>   private mcp: Client;
>   private anthropic: Anthropic;
>   private transport: StdioClientTransport | null = null;
>   private tools: Tool[] = [];
>
>   constructor() {
>     this.anthropic = new Anthropic({
>       apiKey: ANTHROPIC_API_KEY,
>     });
>     // 'auto' probes server/discover, falling back to the 2025-11-25 handshake.
>     // The SDK's default is 'legacy'.
>     this.mcp = new Client(
>       { name: "mcp-client-cli", version: "1.0.0" },
>       { versionNegotiation: { mode: "auto" } },
>     );
>   }
>   // methods will go here
> }
> ```
>
> ### Управление подключениями к серверу
>
> Далее мы реализуем метод подключения к серверу MCP:
>
> ```typescript theme={null}
> async connectToServer(serverScriptPath: string) {
>   try {
>     const isJs = serverScriptPath.endsWith(".js");
>     const isPy = serverScriptPath.endsWith(".py");
>     if (!isJs && !isPy) {
>       throw new Error("Server script must be a .js or .py file");
>     }
>     const command = isPy
>       ? process.platform === "win32"
>         ? "python"
>         : "python3"
>       : process.execPath;
>
>     this.transport = new StdioClientTransport({
>       command,
>       args: [serverScriptPath],
>     });
>     await this.mcp.connect(this.transport);
>
>     const toolsResult = await this.mcp.listTools();
>     this.tools = toolsResult.tools.map((tool) => {
>       return {
>         name: tool.name,
>         description: tool.description,
>         input_schema: tool.inputSchema,
>       };
>     });
>     console.log(
>       "Connected to server with tools:",
>       this.tools.map(({ name }) => name)
>     );
>   } catch (e) {
>     console.log("Failed to connect to MCP server: ", e);
>     throw e;
>   }
> }
> ```
>
> ### Логика обработки запросов
>
> Теперь давайте добавим основные функции для обработки запросов и обработки вызовов инструментов:
>
> ```typescript theme={null}
> async processQuery(query: string) {
>   const messages: MessageParam[] = [
>     {
>       role: "user",
>       content: query,
>     },
>   ];
>
>   let response = await this.anthropic.messages.create({
>     model: MODEL,
>     max_tokens: MAX_TOKENS,
>     messages,
>     tools: this.tools,
>   });
>
>   const finalText: string[] = [];
>
>   for (let turn = 0; turn < MAX_TOOL_TURNS; turn++) {
>     const toolUses: ToolUseBlock[] = [];
>
>     for (const block of response.content) {
>       if (block.type === "text") {
>         finalText.push(block.text);
>       } else if (block.type === "tool_use") {
>         toolUses.push(block);
>       }
>     }
>
>     if (toolUses.length === 0) {
>       return finalText.join("\n");
>     }
>
>     const toolResults: ToolResultBlockParam[] = [];
>     for (const toolUse of toolUses) {
>       const toolArgs = toolUse.input as { [x: string]: unknown } | undefined;
>       finalText.push(
>         `[Calling tool ${toolUse.name} with args ${JSON.stringify(toolArgs)}]`
>       );
>
>       const result = await this.mcp.callTool({
>         name: toolUse.name,
>         arguments: toolArgs,
>       });
>
>       toolResults.push({
>         type: "tool_result",
>         tool_use_id: toolUse.id,
>         content: result.content
>           .filter((block) => block.type === "text")
>           .map((block) => block.text)
>           .join("\n"),
>         is_error: result.isError === true,
>       });
>     }
>
>     messages.push({
>       role: "assistant",
>       content: response.content as unknown as ContentBlockParam[],
>     });
>     messages.push({ role: "user", content: toolResults });
>
>     response = await this.anthropic.messages.create({
>       model: MODEL,
>       max_tokens: MAX_TOKENS,
>       messages,
>       tools: this.tools,
>     });
>   }
>
>   // The turn cap was hit. Keep the last response's text. If it asked for
>   // more tools, say they were not run.
>   let wantsTools = false;
>   for (const block of response.content) {
>     if (block.type === "text") {
>       finalText.push(block.text);
>     } else if (block.type === "tool_use") {
>       wantsTools = true;
>     }
>   }
>   if (wantsTools) {
>     finalText.push(`[Stopped after ${MAX_TOOL_TURNS} tool-use turns]`);
>   }
>   return finalText.join("\n");
> }
> ```
>
> Каждый ход собирает каждый блок `tool_use` перед вызовом сервера, затем отправляет весь ход помощника обратно в том виде, в каком он был возвращен (включая мыслительные блоки), за которым следует одно пользовательское сообщение, содержащее блок `tool_result` для каждого вызова. `callTool` возвращает `CallToolResult`, `content` которого представляет собой список блоков, поэтому код сужается до блоков `text` перед чтением `.text`. Инструмент, который дает сбой, сюда не выдает: он отвечает с установленным `isError`, и передача этого флага как `is_error` позволяет Claude прочитать сообщение и попробовать что-то еще. Каждый запрос содержит `tools`, поэтому Claude может продолжать вызывать инструменты до тех пор, пока не будет получен ответ, вплоть до раундов `MAX_TOOL_TURNS`.
>
> ### Интерфейс интерактивного чата
>
> Теперь мы добавим цикл чата и функцию очистки:
>
> ```typescript theme={null}
> async chatLoop() {
>   const rl = readline.createInterface({
>     input: process.stdin,
>     output: process.stdout,
>   });
>   // rl.question() doesn't reject on stdin EOF on its own. Wire its close
>   // event to an AbortSignal so EOF (Ctrl-D) and SIGINT both unblock it.
>   const ac = new AbortController();
>   const onClose = () => ac.abort();
>   rl.on("close", onClose);
>   const onSigint = () => rl.close();
>   process.once("SIGINT", onSigint);
>
>   try {
>     console.log("\nMCP Client Started!");
>     console.log("Type your queries or 'quit' to exit.");
>
>     while (true) {
>       let message: string;
>       try {
>         message = await rl.question("\nQuery: ", { signal: ac.signal });
>       } catch {
>         break;
>       }
>
>       if (message.toLowerCase() === "quit") {
>         break;
>       }
>       const response = await this.processQuery(message);
>       console.log("\n" + response);
>     }
>   } finally {
>     process.off("SIGINT", onSigint);
>     rl.off("close", onClose);
>     rl.close();
>   }
> }
>
> async cleanup() {
>   await this.mcp.close();
> }
> ```
>
> Закрытие стандартного ввода (Ctrl-D) или нажатие Ctrl-C прерывает ожидающий `rl.question()` и выходит из цикла, поэтому клиент достигает `cleanup()` и завершает работу со статусом 0 вместо сбоя с `ERR_USE_AFTER_CLOSE`.
>
> ### Основная точка входа
>
> Наконец, мы добавим основную логику выполнения:
>
> ```typescript theme={null}
> async function main() {
>   if (process.argv.length < 3) {
>     console.log("Usage: node build/index.js <path_to_server_script>");
>     return;
>   }
>   const mcpClient = new MCPClient();
>   try {
>     await mcpClient.connectToServer(process.argv[2]);
>     await mcpClient.chatLoop();
>   } catch (e) {
>     console.error("Error:", e);
>     await mcpClient.cleanup();
>     process.exit(1);
>   } finally {
>     await mcpClient.cleanup();
>     process.exit(0);
>   }
> }
>
> main();
> ```
>
> ## Запуск клиента
>
> Чтобы запустить клиент с любым сервером MCP:
>
> ```bash theme={null}
> # Build TypeScript
> npm run build
>
> # Run the client
> node build/index.js path/to/server.py # python server
> node build/index.js path/to/build/index.js # node server
> ```
>
> > [!NOTE]
> >
> > Если вы продолжаете [учебник по погоде из краткого руководства по серверу](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/weather-server-typescript), ваша команда может выглядеть примерно так: `node build/index.js .../quickstart-resources/weather-server-typescript/build/index.js`
>
> **Клиент будет:**
>
> 1. Подключиться к указанному серверу
> 2. Список доступных инструментов
> 3. Начните сеанс интерактивного чата, где вы сможете:
>    * Введите запросы
>    * См. исполнения инструмента
>    * Получить ответы от Claude
>
> ## Как это работает
>
> Когда вы отправляете запрос:
>
> 1. Клиент получает список доступных инструментов с сервера.
> 2. Ваш запрос отправляется Claude вместе с описаниями инструментов.
> 3. Claude решает, какие инструменты (если есть) использовать
> 4. Клиент выполняет каждый запрошенный вызов инструмента через сервер.
> 5. Помощник поворачивается, и все результаты инструментов возвращаются Claude одним запросом, а инструменты снова прикрепляются.
> 6. Claude либо запрашивает дополнительные инструменты (цикл допускает до `MAX_TOOL_TURNS` раундов), либо предоставляет ответ на естественном языке.
> 7. Вам будет показан ответ
>
> ## Лучшие практики
>
> 1. **Обработка ошибок**
>    * Используйте систему типов TypeScript для лучшего обнаружения ошибок.
>    * Проверьте `result.isError` вместо того, чтобы ожидать, что неисправный инструмент выдаст ошибку.
>    * Предоставление осмысленных сообщений об ошибках.
>    * Грамотное решение проблем с подключением
> 2. **Безопасность**
>    * Надежное хранение ключей API в `.env`
>    * Проверка ответов сервера
>    * Будьте осторожны с разрешениями для инструментов.
>
> ## Устранение неполадок
>
> ### Проблемы с путем к серверу
>
> * Дважды проверьте правильность пути к скрипту вашего сервера.
> * Используйте абсолютный путь, если относительный путь не работает.
> * Для пользователей Windows обязательно используйте в пути косую черту (/) или экранированную обратную косую черту (\\).
> * Убедитесь, что файл сервера имеет правильное расширение (.js для Node.js или .py для Python).
>
> Пример правильного использования пути:
>
> ```bash theme={null}
> # Relative path
> node build/index.js ./server/build/index.js
>
> # Absolute path
> node build/index.js /Users/username/projects/mcp-server/build/index.js
>
> # Windows path (either format works)
> node build/index.js C:/projects/mcp-server/build/index.js
> node build/index.js C:\\projects\\mcp-server\\build\\index.js
> ```
>
> ### Время ответа
>
> * Для возврата первого ответа может потребоваться до 30 секунд.
> * Это нормально и происходит, когда:
>   * Сервер инициализируется.
>   * Claude обрабатывает запрос
>   * Инструменты выполняются
> * Последующие ответы обычно выполняются быстрее.
> * Не прерывайте процесс в течение этого начального периода ожидания.
>
> ### Распространенные сообщения об ошибках
>
> Если вы видите:
>
> * `Error: Cannot find module`: проверьте папку сборки и убедитесь, что компиляция TypeScript прошла успешно.
> * `Connection closed`: проверьте путь к серверу и запустите команду сервера напрямую, чтобы проверить, запускается ли она.
> * `Tool execution failed`: убедитесь, что установлены необходимые переменные среды инструмента.
> * `ANTHROPIC_API_KEY is not set`: проверьте файл .env и переменные среды.
> * `TypeError`: убедитесь, что вы используете правильные типы аргументов инструмента.
> * `BadRequestError`: убедитесь, что у вас достаточно кредитов для доступа к Anthropic API.

> [tab] Java
>
> > [!NOTE]
> >
> > Этот клиент использует протокол MCP версии 2025-11-25, поддерживаемый последней стабильной версией Java SDK. Он подключается к серверам, которые принимают эту версию, но не к серверам, которые принимают только 28 июля 2026 г. См. раздел [обратная совместимость](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning.md#backward-compatibility-with-initialization-based-versions).
>
> > [!NOTE]
> >
> > Это краткая демонстрационная версия, основанная на автоматической настройке Spring AI MCP и средствах запуска загрузки.
> > Чтобы узнать, как создавать синхронизированные и асинхронные клиенты MCP вручную, обратитесь к документации [Java SDK Client](https://java.sdk.modelcontextprotocol.io/).
>
> В этом примере показано, как создать интерактивного чат-бота, который сочетает в себе протокол контекста модели Spring AI (MCP) с [сервером Brave Search MCP](https://github.com/modelcontextprotocol/servers-archived/tree/main/src/brave-search). Приложение создает диалоговый интерфейс на основе модели искусственного интеллекта Claude от Anthropic, который может выполнять поиск в Интернете с помощью Brave Search, обеспечивая взаимодействие на естественном языке с веб-данными в реальном времени.
> [Полный код этого руководства можно найти здесь.](https://github.com/spring-projects/spring-ai-examples/tree/main/model-context-protocol/web-search/brave-chatbot)
>
> ## Системные требования
>
> Прежде чем начать, убедитесь, что ваша система соответствует этим требованиям:
>
> * Java 17 или выше
> * Maven 3.6+
> * НПМ
> * Антропный API-ключ (Claude)
> * API-ключ Brave Search
>
> ## Настройка среды
>
> 1. Установите [npm](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm), который включает `npx`.
>
> 2. Клонируйте репозиторий:
>
>    ```bash theme={null}
>    git clone https://github.com/spring-projects/spring-ai-examples.git
>    cd spring-ai-examples/model-context-protocol/web-search/brave-chatbot
>    ```
>
> 3. Настройте ключи API:
>
>    ```bash theme={null}
>    export ANTHROPIC_API_KEY='your-anthropic-api-key-here'
>    export BRAVE_API_KEY='your-brave-api-key-here'
>    ```
>
> 4. Создайте приложение:
>
>    ```bash theme={null}
>    ./mvnw clean install
>    ```
>
> 5. Запустите приложение с помощью Maven:
>    ```bash theme={null}
>    ./mvnw spring-boot:run
>    ```
>
> > [!WARNING]
> >
> > Обязательно храните ключи `ANTHROPIC_API_KEY` и `BRAVE_API_KEY` в безопасности!
>
> ## Как это работает
>
> Приложение интегрирует Spring AI с сервером Brave Search MCP посредством нескольких компонентов:
>
> ### Конфигурация клиента MCP
>
> 1. Необходимые зависимости в pom.xml:
>
> ```xml theme={null}
> <dependency>
>     <groupId>org.springframework.ai</groupId>
>     <artifactId>spring-ai-starter-mcp-client</artifactId>
> </dependency>
> <dependency>
>     <groupId>org.springframework.ai</groupId>
>     <artifactId>spring-ai-starter-model-anthropic</artifactId>
> </dependency>
> ```
>
> 2. Свойства приложения (application.yml):
>
> ```yml theme={null}
> spring:
>   ai:
>     mcp:
>       client:
>         enabled: true
>         name: brave-search-client
>         version: 1.0.0
>         type: SYNC
>         request-timeout: 20s
>         stdio:
>           servers-configuration: classpath:/mcp-servers-config.json
>         toolcallback:
>           enabled: true
>     anthropic:
>       api-key: ${ANTHROPIC_API_KEY}
> ```
>
> Это активирует `spring-ai-starter-mcp-client` для создания одного или нескольких `McpClient` на основе предоставленной конфигурации сервера.
> Свойство `spring.ai.mcp.client.toolcallback.enabled=true` включает механизм обратного вызова инструмента, который автоматически регистрирует все инструменты MCP как инструменты Spring AI.
> Он включен по умолчанию.
>
> 3. Конфигурация сервера MCP (`mcp-servers-config.json`):
>
> ```json theme={null}
> {
>   "mcpServers": {
>     "brave-search": {
>       "command": "npx",
>       "args": ["-y", "@modelcontextprotocol/server-brave-search@0.6.2"],
>       "env": {
>         "BRAVE_API_KEY": "<PUT YOUR BRAVE API KEY>"
>       }
>     }
>   }
> }
> ```
>
> ### Реализация чата
>
> Чат-бот реализован с использованием ChatClient Spring AI с интеграцией инструмента MCP:
>
> ```java theme={null}
> var chatClient = chatClientBuilder
>     .defaultSystem("You are useful assistant, expert in AI and Java.")
>     .defaultTools(SyncMcpToolCallbackProvider.builder().mcpClients(mcpSyncClients).build())
>     .defaultAdvisors(MessageChatMemoryAdvisor.builder(MessageWindowChatMemory.builder().build()).build())
>     .build();
> ```
>
> Ключевые особенности:
>
> * Использует модель Claude AI для понимания естественного языка
> * интегрирует Brave Search через MCP для возможности веб-поиска в реальном времени.
> * Поддерживает память разговоров с помощью MessageWindowChatMemory.
> * Запускается как интерактивное приложение командной строки.
>
> ### Сборка и запуск
>
> ```bash theme={null}
> ./mvnw clean install
> java -jar ./target/ai-mcp-brave-chatbot-0.0.1-SNAPSHOT.jar
> ```
>
> или
>
> ```bash theme={null}
> ./mvnw spring-boot:run
> ```
>
> Приложение начнет интерактивный сеанс чата, где вы сможете задавать вопросы. Чат-бот будет использовать Brave Search, когда ему потребуется найти информацию в Интернете, чтобы ответить на ваши запросы.
>
> Чат-бот может:
>
> * Отвечайте на вопросы, используя встроенные знания.
> * Выполняйте поиск в Интернете, когда это необходимо, с помощью Brave Search.
> * Помните контекст предыдущих сообщений в беседе.
> * Объедините информацию из нескольких источников, чтобы дать исчерпывающие ответы.
>
> ### Расширенная конфигурация
>
> Клиент MCP поддерживает дополнительные параметры конфигурации:
>
> * Настройка клиента с помощью bean-компонентов `McpClientCustomizer<McpClient.SyncSpec>` или `McpClientCustomizer<McpClient.AsyncSpec>`.
> * Несколько клиентов с несколькими типами транспорта: `STDIO` и Streamable HTTP.
> * Интеграция со средой выполнения инструментов Spring AI
> * Автоматическая инициализация клиента и управление жизненным циклом
>
> Чтобы подключиться к удаленному серверу MCP через Streamable HTTP, настройте URL-адрес подключения:
>
> ```properties theme={null}
> spring.ai.mcp.client.streamable-http.connections.server1.url=http://localhost:8080
> ```
>
> Для приложений на основе WebFlux вместо этого можно использовать стартер WebFlux:
>
> ```xml theme={null}
> <dependency>
>     <groupId>org.springframework.ai</groupId>
>     <artifactId>spring-ai-starter-mcp-client-webflux</artifactId>
> </dependency>
> ```
>
> Обеспечивает аналогичную функциональность, но использует реализацию транспорта Streamable HTTP на основе WebFlux, рекомендуемую для производственных развертываний.

> [tab] Kotlin
>
> > [!NOTE]
> >
> > Этот клиент использует протокол MCP версии 2025-11-25, поддерживаемый последней стабильной версией Kotlin SDK. Он подключается к серверам, которые принимают эту версию, но не к серверам, которые принимают только 28 июля 2026 г. См. раздел [обратная совместимость](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning.md#backward-compatibility-with-initialization-based-versions).
>
> [Полный код этого руководства можно найти здесь.](https://github.com/modelcontextprotocol/kotlin-sdk/tree/main/samples/kotlin-mcp-client)
>
> ## Системные требования
>
> Перед началом убедитесь, что ваша система соответствует этим требованиям:
>
> * JDK 17 или более поздней версии
> * Антропный API-ключ (Claude)
>
> ## Настройка среды
>
> Сначала давайте установим `java` и `gradle`, если вы еще этого не сделали.
> Вы можете скачать `java` с [официального сайта Oracle JDK](https://www.oracle.com/java/technologies/downloads/).
> Проверьте установку `java`:
>
> ```bash theme={null}
> java --version
> ```
>
> Теперь давайте создадим и настроим ваш проект:
>
> ```bash macOS/Linux theme={null}
> # Create a new directory for our project
> mkdir kotlin-mcp-client
> cd kotlin-mcp-client
>
> # Initialize a new kotlin project
> gradle init
> ```
>
> ```powershell Windows theme={null}
> # Create a new directory for our project
> md kotlin-mcp-client
> cd kotlin-mcp-client
> # Initialize a new kotlin project
> gradle init
> ```
>
> После запуска `gradle init` выберите **Application** в качестве типа проекта и **Kotlin** в качестве языка программирования.
>
> Альтернативно вы можете создать приложение Kotlin с помощью [мастера проектов IntelliJ IDEA](https://kotlinlang.org/docs/jvm-get-started.html).
>
> После создания проекта замените содержимое вашего `build.gradle.kts` на:
>
> ```kotlin build.gradle.kts theme={null}
> // Check latest versions at https://github.com/modelcontextprotocol/kotlin-sdk/releases
> val mcpVersion = "0.16.0"
> val ktorVersion = "3.2.3"
> val anthropicVersion = "2.15.0"
> val slf4jVersion = "2.0.17"
>
> plugins {
>     kotlin("jvm") version "2.3.20"
>     id("com.gradleup.shadow") version "8.3.9"
>     application
> }
>
> version = "0.1.0"
>
> repositories {
>     mavenCentral()
> }
>
> application {
>     mainClass.set("MainKt")
> }
>
> dependencies {
>     implementation("io.modelcontextprotocol:kotlin-sdk:$mcpVersion")
>     implementation("io.ktor:ktor-client-cio:$ktorVersion")
>     implementation("com.anthropic:anthropic-java:$anthropicVersion")
>     implementation("org.slf4j:slf4j-simple:$slf4jVersion")
> }
> ```
>
> Убедитесь, что все настроено правильно:
>
> ```bash theme={null}
> ./gradlew build
> ```
>
> ## Настройка ключа API
>
> Вам понадобится ключ Anthropic API из [Anthropic Console](https://console.anthropic.com/settings/keys).
>
> Настройте ключ API:
>
> ```bash theme={null}
> export ANTHROPIC_API_KEY='your-anthropic-api-key-here'
> ```
>
> > [!WARNING]
> >
> > Обеспечьте безопасность вашего `ANTHROPIC_API_KEY`!
>
> ## Создание клиента
>
> ### Базовая структура клиента
>
> Сначала давайте создадим базовый клиентский класс:
>
> ```kotlin theme={null}
> private const val MODEL = "claude-haiku-5-5"
> // The model thinks adaptively unless told otherwise, and max_tokens caps thinking
> // plus the reply, so leave room for both.
> private const val MAX_TOKENS = 10_000L
> private const val MAX_TOOL_TURNS = 10
>
> class MCPClient(apiKey: String) : AutoCloseable {
>     private val anthropic = AnthropicOkHttpClient.builder()
>         .apiKey(apiKey)
>         .build()
>
>   private val mcp: Client = Client(
>         clientInfo = Implementation(name = "mcp-client-cli", version = "1.0.0")
>   )
>     private var serverProcess: Process? = null
>     private lateinit var tools: List<ToolUnion>
>
>     // methods will go here
>
>     override fun close() {
>         runBlocking {
>             mcp.close()
>         }
>         serverProcess?.destroy()
>         anthropic.close()
>     }
> }
> ```
>
> ### Управление подключением к серверу
>
> Далее мы реализуем метод подключения к серверу MCP:
>
> ```kotlin theme={null}
> suspend fun connectToServer(serverScriptPath: String) {
>     val command = buildList {
>         when (serverScriptPath.substringAfterLast(".")) {
>             "js" -> add("node")
>             "py" -> add(if (System.getProperty("os.name").lowercase().contains("win")) "python" else "python3")
>             "jar" -> addAll(listOf("java", "-jar"))
>             else -> throw IllegalArgumentException("Server script must be a .js, .py or .jar file")
>         }
>         add(serverScriptPath)
>     }
>
>     val process = ProcessBuilder(command).start()
>     serverProcess = process
>
>     val transport = StdioClientTransport(
>         input = process.inputStream.asSource().buffered(),
>         output = process.outputStream.asSink().buffered(),
>     )
>
>     mcp.connect(transport)
>
>     val toolsResult = mcp.listTools()
>     tools = toolsResult.tools.map { tool ->
>         ToolUnion.ofTool(
>             Tool.builder()
>                 .name(tool.name)
>                 .description(tool.description ?: "")
>                 .inputSchema(
>                     Tool.InputSchema.builder()
>                         .type(JsonValue.from(tool.inputSchema.type))
>                         .properties(tool.inputSchema.properties?.toJsonValue() ?: EmptyJsonObject.toJsonValue())
>                         .putAdditionalProperty("required", JsonValue.from(tool.inputSchema.required))
>                         .build(),
>                 )
>                 .build(),
>         )
>     }
>     println("Connected to server with tools: ${tools.joinToString(", ") { it.tool().get().name() }}")
> }
> ```
>
> > [accordion] Помощник JsonObject.toJsonValue()
> >
> > Этот помощник преобразует kotlinx.serialization `JsonObject` в Anthropic SDK `JsonValue` с помощью Jackson:
> >
> > ```kotlin theme={null}
> > private fun JsonObject.toJsonValue(): JsonValue {
> >     val mapper = ObjectMapper()
> >     val node = mapper.readTree(this.toString())
> >     return JsonValue.fromJsonNode(node)
> > }
> > ```
>
> ### Логика обработки запросов
>
> Теперь давайте добавим основные функции для обработки запросов и обработки вызовов инструментов. Claude может запросить несколько инструментов за один ход и может запросить больше после прочтения их результатов, поэтому клиент запускает цикл: он выполняет каждый запрошенный инструмент, отправляет все результаты обратно в одном сообщении и повторяет до тех пор, пока Claude не ответит без вызовов инструментов или не будет достигнуто `MAX_TOOL_TURNS`:
>
> ```kotlin theme={null}
> suspend fun processQuery(query: String): String {
>     val messages = mutableListOf(
>         MessageParam.builder()
>             .role(MessageParam.Role.USER)
>             .content(query)
>             .build(),
>     )
>
>     var response = anthropic.messages().create(
>         MessageCreateParams.builder()
>             .model(MODEL)
>             .maxTokens(MAX_TOKENS)
>             .messages(messages)
>             .tools(tools)
>             .build(),
>     )
>
>     val finalText = mutableListOf<String>()
>
>     repeat(MAX_TOOL_TURNS) {
>         val toolUses = mutableListOf<ToolUseBlock>()
>         response.content().forEach { block ->
>             when {
>                 block.isText() -> finalText.add(block.text().get().text())
>                 block.isToolUse() -> toolUses.add(block.toolUse().get())
>             }
>         }
>
>         if (toolUses.isEmpty()) return finalText.joinToString("\n")
>
>         val toolResults = toolUses.map { toolUse ->
>             val toolArgs = toolUse._input().convert(object : TypeReference<Map<String, JsonValue>>() {})
>             finalText.add("[Calling tool ${toolUse.name()} with args $toolArgs]")
>
>             val result = mcp.callTool(
>                 name = toolUse.name(),
>                 arguments = toolArgs ?: emptyMap(),
>             )
>
>             // content is a list of block types, so forward only the text ones. MCP
>             // and Anthropic block shapes differ, so other kinds need converting.
>             ContentBlockParam.ofToolResult(
>                 ToolResultBlockParam.builder()
>                     .toolUseId(toolUse.id())
>                     .content(result.content.filterIsInstance<TextContent>().joinToString("\n") { it.text })
>                     .apply { if (result.isError == true) isError(true) }
>                     .build(),
>             )
>         }
>
>         // Replay the full assistant turn, tool_use blocks included, then send
>         // every tool result of this turn in one user message.
>         messages.add(
>             MessageParam.builder()
>                 .role(MessageParam.Role.ASSISTANT)
>                 .contentOfBlockParams(response.content().map { it.toParam() })
>                 .build(),
>         )
>         messages.add(
>             MessageParam.builder()
>                 .role(MessageParam.Role.USER)
>                 .contentOfBlockParams(toolResults)
>                 .build(),
>         )
>
>         response = anthropic.messages().create(
>             MessageCreateParams.builder()
>                 .model(MODEL)
>                 .maxTokens(MAX_TOKENS)
>                 .messages(messages)
>                 .tools(tools)
>                 .build(),
>         )
>     }
>
>     // The turn cap was hit. Keep the last response's text. If it asked for
>     // more tools, say they were not run.
>     var wantsTools = false
>     response.content().forEach { block ->
>         when {
>             block.isText() -> finalText.add(block.text().get().text())
>             block.isToolUse() -> wantsTools = true
>         }
>     }
>     if (wantsTools) finalText.add("[Stopped after $MAX_TOOL_TURNS tool-use turns]")
>
>     return finalText.joinToString("\n")
> }
> ```
>
> `callTool` возвращает `CallToolResult`. Его `content` представляет собой список блоков, поэтому перед чтением `.text` код сужается до `TextContent`. Инструмент, который дает сбой, сюда не выдает: он отвечает с установленным `isError`, и передача этого флага через `ToolResultBlockParam` позволяет Claude прочитать сообщение и попробовать что-то еще. Каждый результат инструмента содержит `id` блока `tool_use`, на который он отвечает, и ход помощника возвращается точно так же, как и был возвращен, поэтому разговор остается действительным для следующего вызова.
>
> ### Интерактивный чат
>
> Добавим цикл чата:
>
> ```kotlin theme={null}
> suspend fun chatLoop() {
>     println("\nMCP Client Started!")
>     println("Type your queries or 'quit' to exit.")
>
>     while (true) {
>         print("\nQuery: ")
>         val message = readlnOrNull() ?: break
>         if (message.trim().lowercase() == "quit") break
>
>         try {
>             val response = processQuery(message)
>             println("\n$response")
>         } catch (e: Exception) {
>             println("\nError: ${e.message}")
>         }
>     }
> }
> ```
>
> ### Основная точка входа
>
> Наконец, мы добавим основную функцию выполнения:
>
> ```kotlin theme={null}
> fun main(args: Array<String>) = runBlocking {
>     require(args.isNotEmpty()) { "Usage: java -jar <path> <path_to_server_script>" }
>
>     val apiKey = System.getenv("ANTHROPIC_API_KEY")
>     require(!apiKey.isNullOrBlank()) { "ANTHROPIC_API_KEY environment variable is not set" }
>
>     val client = MCPClient(apiKey)
>     client.use {
>         client.connectToServer(args.first())
>         client.chatLoop()
>     }
> }
> ```
>
> ## Запуск клиента
>
> Чтобы запустить клиент с любым сервером MCP:
>
> ```bash theme={null}
> ./gradlew build
>
> # Run the client
> java -jar build/libs/kotlin-mcp-client-0.1.0-all.jar path/to/server.jar # JVM server
> java -jar build/libs/kotlin-mcp-client-0.1.0-all.jar path/to/server.py  # Python server
> java -jar build/libs/kotlin-mcp-client-0.1.0-all.jar path/to/build/index.js # Node server
> ```
>
> Альтернативно вы можете запустить напрямую с Gradle:
>
> ```bash theme={null}
> ./gradlew run --args="path/to/server.jar"
> ```
>
> > [!NOTE]
> >
> > Если вы продолжаете изучать погоду из краткого руководства по серверу, ваша команда может выглядеть примерно так: `java -jar build/libs/kotlin-mcp-client-0.1.0-all.jar .../samples/weather-stdio-server/build/libs/weather-stdio-server-0.1.0-all.jar`
>
> **Клиент будет:**
>
> 1. Подключиться к указанному серверу.
> 2. Список доступных инструментов
> 3. Начните сеанс интерактивного чата, где вы сможете:
>    * Введите запросы
>    * См. исполнения инструмента
>    * Получить ответы от Claude
>
> ## Как это работает
>
> Вот схема рабочего процесса высокого уровня:
>
> ```mermaid theme={null}
> ---
> config:
>     theme: neutral
> ---
> sequenceDiagram
>     actor User
>     participant Client
>     participant Claude
>     participant MCP_Server as MCP Server
>     participant Tools
>
>     User->>Client: Send query
>     Client<<->>MCP_Server: Get available tools
>     Client->>Claude: Send query with tool descriptions
>     loop Until Claude answers without tool_use blocks, or MAX_TOOL_TURNS is reached
>         Claude-->>Client: Return tool_use blocks
>         Client->>MCP_Server: Request every tool execution
>         MCP_Server->>Tools: Execute chosen tools
>         Tools-->>MCP_Server: Return results
>         MCP_Server-->>Client: Send results
>         Client->>Claude: Replay assistant turn, send all tool results in one message
>     end
>     Claude-->>Client: Provide final response
>     Client-->>User: Display response
> ```
>
> Когда вы отправляете запрос:
>
> 1. Клиент получает список доступных инструментов с сервера.
> 2. Ваш запрос отправляется Claude вместе с описаниями инструментов.
> 3. Claude решает, какие инструменты (если есть) использовать
> 4. Клиент выполняет каждый запрошенный вызов инструмента через сервер и пересылает флаг `isError` любого неудачного вызова.
> 5. Клиент повторяет ход помощника и отправляет все результаты работы инструмента обратно Claude в одном сообщении с снова прикрепленными описаниями инструментов.
> 6. Шаги 3–5 повторяются до тех пор, пока Claude не ответит без вызовов инструментов или не будет достигнута цифра `MAX_TOOL_TURNS`.
> 7. Вам будет показан ответ
>
> ## Лучшие практики
>
> 1. **Обработка ошибок**
>    * Проверяйте `result.isError` для каждого результата инструмента и пересылайте его с помощью `isError(true)`, поскольку неисправный инструмент отвечает этим флагом вместо выдачи
>    * Оставьте `MAX_TOOL_TURNS` на месте, чтобы запуск, в ходе которого постоянно запрашиваются инструменты, прекращался с видимым сообщением.
>    * Используйте систему типов Kotlin для явного моделирования ошибок.
>    * Заключайте внешние инструменты и вызовы API в блоки `try-catch`, когда возможны исключения.
>    * Предоставляйте четкие и содержательные сообщения об ошибках.
>    * Грамотная обработка тайм-аутов сети и проблем с подключением
> 2. **Безопасность**
>    * Надежно храните ключи и секреты API в `local.properties`, переменных среды или менеджерах секретов.
>    * Проверьте все внешние ответы, чтобы избежать неожиданного или небезопасного использования данных.
>    * Будьте осторожны с разрешениями и границами доверия при использовании инструментов.
> 3. **Окружающая среда**
>    * Установите `ANTHROPIC_API_KEY` через переменные среды, а не жесткое кодирование
>    * Используйте файлы `.env` с соответствующими правилами `.gitignore` для локальной разработки.
>
> ## Устранение неполадок
>
> ### Проблемы с путем к серверу
>
> * Дважды проверьте правильность пути к скрипту вашего сервера.
> * Используйте абсолютный путь, если относительный путь не работает.
> * Для пользователей Windows обязательно используйте в пути косую черту (/) или экранированную обратную косую черту (\\).
> * Убедитесь, что установлена необходимая среда выполнения (java для Java, npm для Node.js или uv для Python).
> * Убедитесь, что файл сервера имеет правильное расширение (.jar для Java, .js для Node.js или .py для Python).
>
> Пример правильного использования пути:
>
> ```bash theme={null}
> # Relative path
> java -jar build/libs/kotlin-mcp-client-0.1.0-all.jar ./server/build/libs/server.jar
>
> # Absolute path
> java -jar build/libs/kotlin-mcp-client-0.1.0-all.jar /Users/username/projects/mcp-server/build/libs/server.jar
>
> # Windows path (either format works)
> java -jar build/libs/kotlin-mcp-client-0.1.0-all.jar C:/projects/mcp-server/build/libs/server.jar
> java -jar build/libs/kotlin-mcp-client-0.1.0-all.jar C:\\projects\\mcp-server\\build\\libs\\server.jar
> ```
>
> ### Проблемы со сборкой
>
> * Используйте `./gradlew build` или `./gradlew shadowJar` (не `./gradlew jar`), чтобы создать теневой JAR со всеми зависимостями.
> * Если вы получаете ошибки версии JDK, убедитесь, что у вас установлен JDK версии 17 или выше.
>
> ### Время ответа
>
> * Для возврата первого ответа может потребоваться до 30 секунд.
> * Это нормально и происходит, когда:
>   * Сервер инициализируется.
>   * Claude обрабатывает запрос
>   * Инструменты выполняются
> * Последующие ответы обычно выполняются быстрее.
> * Не прерывайте процесс в течение этого начального периода ожидания.
>
> ### Распространенные сообщения об ошибках
>
> Если вы видите:
>
> * `Connection closed`: проверьте путь к серверу и напрямую запустите команду сервера, чтобы проверить, запускается ли она.
> * `Tool execution failed`: убедитесь, что установлены необходимые переменные среды инструмента.
> * `[Stopped after 10 tool-use turns]`: Claude все еще запрашивал инструменты, когда `MAX_TOOL_TURNS` закончился, поэтому увеличьте ограничение или сузьте запрос.
> * `ANTHROPIC_API_KEY is not set`: проверьте переменные среды.

> [tab] C#
>
> [Полный код этого руководства можно найти здесь.](https://github.com/modelcontextprotocol/csharp-sdk/tree/main/samples/QuickstartClient)
>
> ## Системные требования
>
> Перед началом убедитесь, что ваша система соответствует этим требованиям:
>
> * .NET 10.0 или выше
> * Антропный API-ключ (Claude)
> * Windows, Linux или macOS
>
> ## Настройка среды
>
> Сначала создайте новый проект .NET:
>
> ```bash theme={null}
> dotnet new console -n QuickstartClient
> cd QuickstartClient
> ```
>
> Затем добавьте в проект необходимые зависимости:
>
> ```bash theme={null}
> dotnet add package ModelContextProtocol
> dotnet add package Anthropic
> dotnet add package Microsoft.Extensions.Hosting
> dotnet add package Microsoft.Extensions.AI
> ```
>
> ## Настройка ключа API
>
> Вам понадобится ключ Anthropic API из [Anthropic Console](https://console.anthropic.com/settings/keys).
>
> ```bash theme={null}
> dotnet user-secrets init
> dotnet user-secrets set "ANTHROPIC_API_KEY" "<your key here>"
> ```
>
> ## Создание клиента
>
> ### Базовая структура клиента
>
> Сначала давайте настроим базовый клиентский класс в файле `Program.cs`:
>
> ```csharp theme={null}
> using Anthropic;
> using Microsoft.Extensions.AI;
> using Microsoft.Extensions.Configuration;
> using Microsoft.Extensions.Hosting;
> using ModelContextProtocol.Client;
>
> var builder = Host.CreateApplicationBuilder(args);
>
> builder.Configuration
>     .AddEnvironmentVariables()
>     .AddUserSecrets<Program>();
> ```
>
> Это создает начало консольного приложения .NET, которое может считывать ключ API из секретов пользователя.
>
> Далее мы настроим клиент MCP:
>
> ```csharp theme={null}
> var (command, arguments) = GetCommandAndArguments(args);
>
> var clientTransport = new StdioClientTransport(new()
> {
>     Name = "Demo Server",
>     Command = command,
>     Arguments = arguments,
> });
>
> await using var mcpClient = await McpClient.CreateAsync(clientTransport);
>
> var tools = await mcpClient.ListToolsAsync();
> foreach (var tool in tools)
> {
>     Console.WriteLine($"Connected to server with tools: {tool.Name}");
> }
> ```
>
> Добавьте эту функцию в конец файла `Program.cs`:
>
> ```csharp theme={null}
> static (string command, string[] arguments) GetCommandAndArguments(string[] args)
> {
>     return args switch
>     {
>         [var script] when script.EndsWith(".py") => ("python", args),
>         [var script] when script.EndsWith(".js") => ("node", args),
>         [var script] when Directory.Exists(script) || (File.Exists(script) && script.EndsWith(".csproj")) => ("dotnet", ["run", "--project", script, "--no-build"]),
>         _ => throw new NotSupportedException("An unsupported server script was provided. Supported scripts are .py, .js, or .csproj")
>     };
> }
> ```
>
> При этом создается клиент MCP, который будет подключаться к серверу, указанному в качестве аргумента командной строки. Затем он перечисляет доступные инструменты с подключенного сервера.
>
> ### Логика обработки запросов
>
> Теперь давайте добавим основные функции для обработки запросов и обработки вызовов инструментов:
>
> ```csharp theme={null}
> using var anthropicClient = new AnthropicClient(new() { ApiKey = builder.Configuration["ANTHROPIC_API_KEY"] })
>     .AsIChatClient("claude-haiku-5-5")
>     .AsBuilder()
>     .UseFunctionInvocation()
>     .Build();
>
> var options = new ChatOptions
> {
>     MaxOutputTokens = 10000,
>     Tools = [.. tools]
> };
>
> Console.ForegroundColor = ConsoleColor.Green;
> Console.WriteLine("MCP Client Started!");
> Console.ResetColor();
>
> PromptForInput();
> while(Console.ReadLine() is string query && !"exit".Equals(query, StringComparison.OrdinalIgnoreCase))
> {
>     if (string.IsNullOrWhiteSpace(query))
>     {
>         PromptForInput();
>         continue;
>     }
>
>     await foreach (var message in anthropicClient.GetStreamingResponseAsync(query, options))
>     {
>         Console.Write(message);
>     }
>     Console.WriteLine();
>
>     PromptForInput();
> }
>
> static void PromptForInput()
> {
>     Console.WriteLine("Enter a command (or 'exit' to quit):");
>     Console.ForegroundColor = ConsoleColor.Cyan;
>     Console.Write("> ");
>     Console.ResetColor();
> }
> ```
>
> ## Объяснение ключевых компонентов
>
> ### 1. Инициализация клиента
>
> * Клиент инициализируется с помощью `McpClient.CreateAsync()`, который устанавливает тип транспорта и команду для запуска сервера.
>
> ### 2. Подключение к серверу
>
> * Поддерживает серверы Python, Node.js и .NET.
> * Сервер запускается с помощью команды, указанной в аргументах.
> * Настраивает использование stdio для связи с сервером.
> * Инициализирует сеанс и доступные инструменты.
>
> ### 3. Обработка запросов
>
> * Использует [Microsoft.Extensions.AI](https://learn.microsoft.com/dotnet/ai/ai-extensions) для клиента чата.
> * Настраивает `IChatClient` на использование автоматического вызова инструмента (функции).
> * Клиент считывает вводимые пользователем данные и отправляет их Claude.
> * Когда Claude запрашивает инструмент, клиент вызывает его на сервере и отправляет результат обратно Claude.
> * Клиент отображает ответ Claude пользователю.
>
> ## Запуск клиента
>
> Чтобы запустить клиент с любым сервером MCP:
>
> ```bash theme={null}
> dotnet run -- path/to/server.csproj # dotnet server
> dotnet run -- path/to/server.py # python server
> dotnet run -- path/to/server.js # node server
> ```
>
> > [!NOTE]
> >
> > Если вы продолжаете изучать погоду из краткого руководства по серверу, ваша команда может выглядеть примерно так: `dotnet run -- path/to/QuickstartWeatherServer`.
>
> Клиент:
>
> 1. Подключиться к указанному серверу.
> 2. Список доступных инструментов
> 3. Начните сеанс интерактивного чата, где вы сможете:
>    * Введите запросы
>    * Получить ответы от Claude
> 4. Завершите сеанс.
>
> Вот пример того, как это должно выглядеть при подключении к быстрому запуску сервера погоды:
>
> ![](https://mintcdn.com/mcp/4ZXF1PrDkEaJvXpn/images/quickstart-dotnet-client.png?fit=max\&auto=format\&n=4ZXF1PrDkEaJvXpn\&q=85\&s=fcf28dde150d6db879402ad8150c6b23)

> [tab] Ruby
>
> [Полный код этого руководства можно найти здесь.](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/mcp-client-ruby)
>
> ## Системные требования
>
> Перед началом убедитесь, что ваша система соответствует этим требованиям:
>
> * компьютер с macOS, Windows или Linux
> * Установлен Ruby 3.2.0 или выше (требуется [Anthropic SDK](https://github.com/anthropics/anthropic-sdk-ruby))
> * Антропный API-ключ (Claude)
>
> ## Настройка среды
>
> Сначала создайте новый проект Ruby:
>
> ```bash macOS/Linux theme={null}
> # Create project directory
> mkdir mcp-client
> cd mcp-client
>
> # Create a Gemfile
> bundle init
>
> # Add required dependencies
> bundle add anthropic dotenv mcp
>
> # Create our main file
> touch client.rb
> ```
>
> ```powershell Windows theme={null}
> # Create project directory
> mkdir mcp-client
> cd mcp-client
>
> # Create a Gemfile
> bundle init
>
> # Add required dependencies
> bundle add anthropic dotenv mcp
>
> # Create our main file
> new-item client.rb
> ```
>
> ## Настройка ключа API
>
> Вам понадобится ключ Anthropic API из [Anthropic Console](https://console.anthropic.com/settings/keys).
>
> Создайте файл `.env` для его хранения:
>
> ```bash theme={null}
> echo "ANTHROPIC_API_KEY=your-api-key-goes-here" > .env
> ```
>
> Добавьте `.env` к вашему `.gitignore`:
>
> ```bash theme={null}
> echo ".env" >> .gitignore
> ```
>
> > [!WARNING]
> >
> > Обеспечьте безопасность вашего `ANTHROPIC_API_KEY`!
>
> ## Создание клиента
>
> ### Базовая структура клиента
>
> Сначала давайте настроим наши требования и создадим базовый клиентский класс:
>
> ```ruby theme={null}
> require "anthropic"
> require "dotenv/load"
> require "json"
> require "mcp"
>
> class MCPClient
>   ANTHROPIC_MODEL = "claude-haiku-5-5"
>   # The model thinks adaptively unless told otherwise, and max_tokens caps thinking
>   # plus the reply, so leave room for both.
>   MAX_TOKENS = 10000
>   MAX_TOOL_TURNS = 10
>
>   def initialize
>     @mcp_client = nil
>     @transport = nil
>     @anthropic_client = nil
>   end
>
>   # methods will go here
> end
> ```
>
> ### Управление подключениями к серверу
>
> Далее мы реализуем метод подключения к серверу MCP:
>
> ```ruby theme={null}
> def connect_to_server(server_script_path)
>   command = case File.extname(server_script_path)
>   when ".rb"
>     "ruby"
>   when ".py"
>     "python3"
>   when ".js"
>     "node"
>   else
>     raise ArgumentError, "Server script must be a .rb, .py, or .js file."
>   end
>
>   @transport = MCP::Client::Stdio.new(command: command, args: [server_script_path])
>   @mcp_client = MCP::Client.new(transport: @transport)
>   @mcp_client.connect
>
>   tool_names = @mcp_client.tools.map(&:name)
>   puts "\nConnected to server with tools: #{tool_names}"
> end
> ```
>
> ### Логика обработки запросов
>
> Теперь давайте добавим основные функции для обработки запросов и обработки вызовов инструментов. Каждый ход запускает каждый инструмент, который запрашивает Claude, отправляет все результаты обратно в одном сообщении и снова вызывает Claude с подключенными инструментами, пока Claude не ответит без вызова инструмента или не будет достигнуто `MAX_TOOL_TURNS`:
>
> ```ruby theme={null}
> def process_query(query)
>   messages = [{ role: "user", content: query }]
>
>   available_tools = @mcp_client.tools.map do |tool|
>     { name: tool.name, description: tool.description, input_schema: tool.input_schema }
>   end
>
>   final_text = []
>
>   # Initial Claude API call with tools.
>   response = chat(messages, available_tools)
>
>   # Keep calling tools until Claude answers without one, up to a cap.
>   MAX_TOOL_TURNS.times do
>     tool_uses = []
>     response.content.each do |block|
>       case block
>       when Anthropic::Models::TextBlock
>         final_text << block.text
>       when Anthropic::Models::ToolUseBlock
>         tool_uses << block
>       end
>     end
>
>     return final_text.join("\n") if tool_uses.empty?
>
>     # Execute every tool call in this response and collect the results.
>     tool_results = tool_uses.map do |tool_use|
>       result = @mcp_client.call_tool(name: tool_use.name, arguments: tool_use.input)
>       final_text << "[Calling tool #{tool_use.name} with args #{tool_use.input.to_json}]"
>
>       is_error = result.dig("result", "isError") == true
>
>       # content is a list of block types, so forward only the text ones.
>       tool_result_content = result.dig("result", "content")
>       result_text = if tool_result_content.is_a?(Array)
>         tool_result_content.filter_map { |content_item| content_item["text"] }.join("\n")
>       else
>         tool_result_content.to_s
>       end
>
>       { type: "tool_result", tool_use_id: tool_use.id, content: result_text, is_error: is_error }
>     end
>
>     # Append the assistant's response and all tool results, in one user
>     # message, to the history. Every tool_use needs a matching tool_result.
>     messages << { role: "assistant", content: assistant_content(response) }
>     messages << { role: "user", content: tool_results }
>
>     response = chat(messages, available_tools)
>   end
>
>   # The turn cap was hit. Keep the last response's text. If it asked for
>   # more tools, say they were not run.
>   response.content.each do |block|
>     final_text << block.text if block.is_a?(Anthropic::Models::TextBlock)
>   end
>   if response.content.any?(Anthropic::Models::ToolUseBlock)
>     final_text << "[Stopped after #{MAX_TOOL_TURNS} tool-use turns]"
>   end
>   final_text.join("\n")
> end
> ```
>
> ### Интерфейс интерактивного чата
>
> Теперь мы добавим цикл чата и функцию очистки, а затем частные помощники, от которых зависит `process_query`:
>
> ```ruby theme={null}
> def chat_loop
>   puts <<~MESSAGE
>     MCP Client Started!
>     Type your queries or 'quit' to exit.
>   MESSAGE
>
>   loop do
>     print "\nQuery: "
>     line = $stdin.gets
>     break if line.nil?
>
>     query = line.chomp.strip
>     break if query.downcase == "quit"
>     next if query.empty?
>
>     begin
>       response = process_query(query)
>       puts "\n#{response}"
>     rescue => e
>       puts "\nError: #{e.message}"
>     end
>   end
> end
>
> def cleanup
>   @transport&.close
> end
>
> private
>
> # Convert a response's content blocks back into request parameters. Thinking
> # blocks must go back unchanged, signature included, or the API rejects the
> # follow-up request.
> def assistant_content(response)
>   response.content.filter_map do |block|
>     case block
>     when Anthropic::Models::TextBlock
>       { type: "text", text: block.text }
>     when Anthropic::Models::ToolUseBlock
>       { type: "tool_use", id: block.id, name: block.name, input: block.input }
>     when Anthropic::Models::ThinkingBlock
>       { type: "thinking", thinking: block.thinking, signature: block.signature }
>     when Anthropic::Models::RedactedThinkingBlock
>       { type: "redacted_thinking", data: block.data }
>     end
>   end
> end
>
> # Tools are passed on every call so Claude can keep calling them across turns.
> def chat(messages, tools)
>   anthropic_client.messages.create(
>     model: ANTHROPIC_MODEL,
>     max_tokens: MAX_TOKENS,
>     messages: messages,
>     tools: tools
>   )
> end
>
> def anthropic_client
>   @anthropic_client ||= Anthropic::Client.new(api_key: ENV["ANTHROPIC_API_KEY"])
> end
> ```
>
> ### Основная точка входа
>
> Наконец, мы добавим основную логику выполнения:
>
> ```ruby theme={null}
> if ARGV.empty?
>   puts "Usage: ruby client.rb <path_to_server_script>"
>   exit 1
> end
>
> client = MCPClient.new
>
> begin
>   client.connect_to_server(ARGV[0])
>
>   api_key = ENV["ANTHROPIC_API_KEY"]
>   if api_key.nil? || api_key.empty?
>     puts <<~MESSAGE
>       No ANTHROPIC_API_KEY found. To query these tools with Claude, set your API key:
>         export ANTHROPIC_API_KEY=your-api-key-here
>     MESSAGE
>     exit
>   end
>
>   client.chat_loop
> rescue => e
>   puts "Error: #{e.message}"
>   exit 1
> ensure
>   client.cleanup
> end
> ```
>
> Полный файл `client.rb` можно найти [здесь](https://github.com/modelcontextprotocol/quickstart-resources/blob/main/mcp-client-ruby/client.rb).
>
> ## Объяснение ключевых компонентов
>
> ### 1. Инициализация клиента
>
> * Класс `MCPClient` инициализируется нулевыми ссылками для отложенной настройки.
> * Клиент Anthropic лениво инициализируется с помощью метода `anthropic_client`.
> * Использует `dotenv` для загрузки переменных среды из `.env`
>
> ### 2. Подключение к серверу
>
> * Поддерживает серверы Ruby, Python и Node.js.
> * Использует `File.extname` для определения типа сценария сервера.
> * Использует `MCP::Client::Stdio` для транспорта stdio
> * Инициализирует клиент MCP и выводит список доступных инструментов.
>
> ### 3. Обработка запросов
>
> * Сопоставляет инструменты MCP с форматом инструментов Anthropic (`name`, `description`, `input_schema`).
> * Использует `Anthropic::Models::TextBlock` и `Anthropic::Models::ToolUseBlock` для сопоставления с образцом.
> * Повторяет до `MAX_TOOL_TURNS` раз, запуская каждый вызов инструмента в каждом ответе.
> * Выполняет вызовы инструментов через `@mcp_client.call_tool`.
> * Извлекает содержимое результатов инструмента с помощью `result.dig("result", "content")` и флаг ошибки с помощью `result.dig("result", "isError")`.
> * Отправляет все блоки `tool_result` хода в одном сообщении пользователя, каждый со своими `tool_use_id` и `is_error`.
> * Воспроизводит ход помощника с помощью `assistant_content`, который обходит мыслительные блоки, сохраняя их сигнатуры.
> * Использует помощник `chat`, который передает `tools` и `MAX_TOKENS` при каждом вызове API.
>
> ### 4. Интерактивный интерфейс
>
> * Предоставляет простой интерфейс командной строки.
> * Обрабатывает ввод пользователя и отображает ответы.
> * Пропускает пустые запросы.
> * Включает базовую обработку ошибок.
>
> ### 5. Управление ресурсами
>
> * Правильная очистка транспорта через `begin`...`ensure`
> * `rescue` верхнего уровня для обработки ошибок.
> * Проверка ключа API после подключения к серверу
>
> ## Запуск клиента
>
> Чтобы запустить клиент с любым сервером MCP:
>
> ```bash theme={null}
> bundle exec ruby client.rb path/to/server.rb # ruby server
> bundle exec ruby client.rb path/to/server.py # python server
> bundle exec ruby client.rb path/to/build/index.js # node server
> ```
>
> > [!NOTE]
> >
> > Если вы продолжаете [учебник по погоде из краткого руководства по серверу](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/weather-server-ruby), ваша команда может выглядеть примерно так: `bundle exec ruby client.rb /path/to/weather-server-ruby/weather.rb`
>
> Клиент:
>
> 1. Подключиться к указанному серверу.
> 2. Список доступных инструментов
> 3. Начните сеанс интерактивного чата, где вы сможете:
>    * Введите запросы
>    * См. исполнения инструмента
>    * Получить ответы от Claude
>
> ## Как это работает
>
> Когда вы отправляете запрос:
>
> 1. Клиент получает список доступных инструментов с сервера.
> 2. Ваш запрос отправляется Claude вместе с описаниями инструментов.
> 3. Claude решает, какие инструменты (если таковые имеются) использовать
> 4. Клиент выполняет каждый запрошенный вызов инструмента через сервер.
> 5. Помощник поворачивается, и все результаты работы с инструментами отправляются обратно Claude с снова прикрепленными инструментами.
> 6. Шаги 3–5 повторяются до тех пор, пока Claude не ответит без вызова инструмента или не будет достигнута цифра `MAX_TOOL_TURNS`.
> 7. Claude обеспечивает ответ на естественном языке
> 8. Вам будет показан ответ
>
> ## Лучшие практики
>
> 1. **Обработка ошибок**
>    * Перенос вызовов инструментов в блоки `begin`...`rescue`
>    * Проверяйте `isError` для каждого результата инструмента и пересылайте его как `is_error` вместо того, чтобы ожидать, что неисправный инструмент поднимет
>    * Предоставление осмысленных сообщений об ошибках.
>    * Грамотное решение проблем с подключением
> 2. **Управление ресурсами**
>    * Всегда закрывать транспорт по завершении
>    * Используйте `begin`...`ensure` для правильной очистки.
>    * Использование инструмента Cap превращается в `MAX_TOOL_TURNS`, поэтому один запрос не может выполняться бесконечно
>    * Обработка отключений сервера
> 3. **Безопасность**
>    * Надежное хранение ключей API в `.env`
>    * Проверка ответов сервера
>    * Будьте осторожны с разрешениями для инструментов.
> 4. **Имена инструментов**
>    * Имена инструментов можно проверить по [формату из спецификации](https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md#tool-names)
>    * Если имя инструмента соответствует указанному формату, оно не должно пройти проверку клиентом MCP.
>
> ## Устранение неполадок
>
> ### Проблемы с путем к серверу
>
> * Дважды проверьте правильность пути к скрипту вашего сервера.
> * Используйте абсолютный путь, если относительный путь не работает.
> * Для пользователей Windows обязательно используйте в пути косую черту (/) или экранированную обратную косую черту (\\).
> * Убедитесь, что файл сервера имеет правильное расширение (.py для Python, .js для Node.js или .rb для Ruby).
>
> Пример правильного использования пути:
>
> ```bash theme={null}
> # Relative path
> bundle exec ruby client.rb ./server/weather.rb
>
> # Absolute path
> bundle exec ruby client.rb /Users/username/projects/mcp-server/weather.rb
>
> # Windows path (either format works)
> bundle exec ruby client.rb C:/projects/mcp-server/weather.rb
> bundle exec ruby client.rb C:\\projects\\mcp-server\\weather.rb
> ```
>
> ### Время ответа
>
> * Для возврата первого ответа может потребоваться до 30 секунд.
> * Это нормально и происходит, когда:
>   * Сервер инициализируется.
>   * Claude обрабатывает запрос
>   * Инструменты выполняются
> * Последующие ответы обычно выполняются быстрее.
> * Не прерывайте процесс в течение этого начального периода ожидания.
>
> ### Распространенные сообщения об ошибках
>
> Если вы видите:
>
> * `Failed to spawn server process`: убедитесь, что команда (`ruby`, `python3`, `node`) доступна.
> * `Server process has exited` или `Failed to write to server process`: проверьте путь к серверу и запустите команду сервера напрямую, чтобы увидеть, запускается ли она.
> * `Tool execution failed`: убедитесь, что установлены необходимые переменные среды инструмента.
> * `Anthropic::Errors::AuthenticationError`: убедитесь, что ваш файл `.env` имеет действительный `ANTHROPIC_API_KEY`.
> * `[Stopped after 10 tool-use turns]`: Claude продолжал запрашивать инструменты, поэтому клиент остановился на `MAX_TOOL_TURNS` и вернул собранный на данный момент текст.

> [tab] Rust
>
> [Полный код этого руководства можно найти здесь.](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/mcp-client-rust)
>
> ## Системные требования
>
> Прежде чем начать, убедитесь, что ваша система соответствует этим требованиям:
>
> * [Rust and Cargo](https://www.rust-lang.org/tools/install) 1.88 или новее
> * Антропный API-ключ (Claude)
> * Python, Node.js или исполняемый сервер MCP для подключения к
>
> ## Настройка среды
>
> Сначала создайте новый проект Rust:
>
> ```bash theme={null}
> cargo new mcp-client-rust
> cd mcp-client-rust
> ```
>
> Замените содержимое `Cargo.toml` следующим:
>
> ```toml Cargo.toml theme={null}
> [package]
> name = "mcp-client-rust"
> version = "0.1.0"
> edition = "2024"
>
> [dependencies]
> anyhow = "1.0.104"
> jsonschema = "0.59"
> # Only the client half of rmcp is needed, over a child-process stdio transport.
> rmcp = { version = "3.4", features = [
>     "client",
>     "transport-io",
>     "transport-child-process",
> ], default-features = false }
> # The Messages API is called directly, which keeps the provider's content
> # blocks verbatim. That matters for signed thinking blocks; see request_model.
> reqwest = { version = "0.13", features = ["json"] }
> serde = { version = "1.0", features = ["derive"] }
> serde_json = "1.0.151"
> tokio = { version = "1.53", features = ["full"] }
> dotenvy = "0.15.7"
> ```
>
> Крейт [`rmcp`](https://github.com/modelcontextprotocol/rust-sdk) предоставляет Rust MCP SDK и stdio-транспорт дочернего процесса. Включена только его клиентская половина. Клиент вызывает [API сообщений](https://docs.anthropic.com/en/api/messages) напрямую с помощью [`reqwest`](https://docs.rs/reqwest). При прямом вызове API блоки содержимого каждого ответа сохраняются дословно, что имеет значение, если ответ содержит подписанный мыслительный блок. Крейт [`jsonschema`](https://docs.rs/jsonschema) проверяет структурированные результаты инструмента на соответствие схеме, объявленной инструментом.
>
> ## Настройка ключа API
>
> Вам понадобится ключ Anthropic API из [Anthropic Console](https://console.anthropic.com/settings/keys).
>
> Создайте файл `.env` для его хранения:
>
> ```bash theme={null}
> echo "ANTHROPIC_API_KEY=your-api-key-goes-here" > .env
> ```
>
> Добавьте `.env` к вашему `.gitignore`:
>
> ```bash theme={null}
> echo ".env" >> .gitignore
> ```
>
> Клиент загружает `.env`, когда файл существует. Экспорт `ANTHROPIC_API_KEY` в оболочку также работает.
>
> > [!WARNING]
> >
> > Обеспечьте безопасность вашего `ANTHROPIC_API_KEY`!
>
> ## Создание клиента
>
> Откройте `src/main.rs` и замените его содержимое по мере работы со следующими разделами.
>
> ### Импорт и структура клиента
>
> Сначала добавьте импорт и константы:
>
> ```rust theme={null}
> use anyhow::{Context, Result, bail};
> use jsonschema::Validator;
> use rmcp::model::{
>     CallToolRequestParams, CallToolResult, ClientCapabilities, ClientConfig, Implementation,
>     ProtocolVersion, Tool as McpTool,
> };
> use rmcp::service::{ClientLifecycleMode, ClientServiceExt, RoleClient, RunningService};
> use rmcp::transport::TokioChildProcess;
> use serde::{Deserialize, Serialize};
> use serde_json::{Value, json};
> use std::collections::HashMap;
> use std::time::Duration;
> use tokio::io::{self, AsyncBufReadExt, BufReader};
> use tokio::process::Command;
>
> const MODEL_ANTHROPIC: &str = "claude-haiku-5-5";
> /// The model may think before answering, and max_tokens caps thinking
> /// plus the reply, so leave room for both.
> const MAX_TOKENS: u32 = 10000;
> const MAX_TOOL_TURNS: usize = 10;
>
> const ANTHROPIC_API_BASE: &str = "https://api.anthropic.com";
> const ANTHROPIC_VERSION: &str = "2023-06-01";
> const REQUEST_TIMEOUT: Duration = Duration::from_secs(120);
> ```
>
> `MAX_TOKENS` объединяет в себе размышления и ответы. `MAX_TOOL_TURNS` ограничивает количество вызовов инструмента, которое может занять один запрос. `REQUEST_TIMEOUT` применяется к каждому запросу, отправленному в API сообщений.
>
> Затем добавьте типы для Messages API и структуру клиента:
>
> ```rust theme={null}
> /// One turn of the conversation, as the Messages API takes it.
> ///
> /// `content` is a list of raw blocks rather than typed ones on purpose. An
> /// assistant turn is fed straight back on the next request, and Claude requires
> /// the blocks it sent to return unchanged -- a thinking block's `signature`
> /// included. Reserialising through a narrower type would drop whatever it does
> /// not model.
> #[derive(Serialize, Clone)]
> struct Message {
>     role: &'static str,
>     content: Vec<Value>,
> }
>
> impl Message {
>     fn user(content: Vec<Value>) -> Self {
>         Message {
>             role: "user",
>             content,
>         }
>     }
>
>     fn assistant(content: Vec<Value>) -> Self {
>         Message {
>             role: "assistant",
>             content,
>         }
>     }
> }
>
> /// A tool as the Messages API declares it, converted from an MCP tool.
> #[derive(Serialize, Clone)]
> struct ToolDefinition {
>     name: String,
>     #[serde(skip_serializing_if = "Option::is_none")]
>     description: Option<String>,
>     input_schema: Value,
> }
>
> #[derive(Serialize)]
> struct MessagesRequest<'a> {
>     model: &'a str,
>     max_tokens: u32,
>     messages: &'a [Message],
>     tools: &'a [ToolDefinition],
> }
>
> #[derive(Deserialize)]
> struct MessagesResponse {
>     content: Vec<Value>,
> }
>
> /// The `type` of a content block, when it has one.
> fn block_type(block: &Value) -> &str {
>     block
>         .get("type")
>         .and_then(Value::as_str)
>         .unwrap_or_default()
> }
>
> struct MCPClient {
>     http: reqwest::Client,
>     session: Option<RunningService<RoleClient, ClientConfig>>,
>     tools: Vec<ToolDefinition>,
>     /// Compiled `outputSchema` per tool name. rmcp does not validate results,
>     /// so this client does it with the `jsonschema` crate.
>     output_schemas: HashMap<String, Validator>,
> }
> ```
>
> `Message` хранит блоки контента одного хода как необработанные `serde_json::Value`s. Помощник возвращается к API без изменений при следующем запросе, при этом все мыслительные блоки и его `signature` остаются нетронутыми. `ToolDefinition` — это инструмент, как заявляет API сообщений. `MCPClient` хранит HTTP-клиент, активный сеанс MCP, инструменты в форме Messages API и по одному скомпилированному валидатору для каждого инструмента, который объявляет `outputSchema`.
>
> ### Инициализация клиента
>
> Далее откройте блок `impl MCPClient` с помощью конструктора. Методы в следующих разделах находятся внутри этого блока, который закрывается после `cleanup`:
>
> ```rust theme={null}
> impl MCPClient {
>     fn new() -> Result<Self> {
>         Ok(MCPClient {
>             http: reqwest::Client::builder()
>                 .timeout(REQUEST_TIMEOUT)
>                 .build()
>                 .context("Failed to build HTTP client")?,
>             session: None,
>             tools: Vec::new(),
>             output_schemas: HashMap::new(),
>         })
>     }
> ```
>
> `new` создает `reqwest::Client` с тайм-аутом запроса. Ключ API считывается позже, когда отправляется запрос, поэтому подключение к серверу и перечисление его инструментов работает без него.
>
> ### Проверка вывода структурированного инструмента
>
> Добавьте этот метод внутрь блока `impl MCPClient`:
>
> ```rust theme={null}
>     /// Check a result against its tool's declared `outputSchema`. Error results
>     /// are exempt: they carry a message, not data.
>     fn validate_tool_output(&self, name: &str, result: &CallToolResult) -> Result<()> {
>         let Some(validator) = self.output_schemas.get(name) else {
>             return Ok(());
>         };
>         if result.is_error.unwrap_or(false) {
>             return Ok(());
>         }
>         let Some(structured) = &result.structured_content else {
>             bail!("Tool {name} declares an output schema but returned no structured content");
>         };
>         if let Err(error) = validator.validate(structured) {
>             bail!("Structured content from tool {name} does not match its output schema: {error}");
>         }
>         Ok(())
>     }
> ```
>
> Инструмент может объявить `outputSchema`, и спецификация просит клиентов проверить `structuredContent` на его соответствие. rmcp этого не делает, поэтому клиент сохраняет скомпилированный файл `jsonschema::Validator` для каждого инструмента и проверяет каждый успешный результат. Результат с установленным `is_error` содержит сообщение, поэтому он не учитывается. Инструмент, который объявляет схему и не возвращает структурированный контент, считается ошибкой.
>
> ### Управление подключениями к серверу
>
> Добавьте этот метод внутрь блока `impl MCPClient`:
>
> ```rust theme={null}
>     async fn connect_to_server(&mut self, server_args: &[String]) -> Result<()> {
>         if self.session.is_some() {
>             bail!("Client is already connected to a server");
>         }
>
>         let mut command = Command::new(&server_args[0]);
>         command.args(&server_args[1..]);
>
>         let process = TokioChildProcess::new(command)
>             .with_context(|| format!("Failed to spawn server process for {:?}", server_args))?;
>
>         // Without a ClientConfig the client would report rmcp's own crate name
>         // and version rather than its own.
>         let config = ClientConfig::new(
>             ClientCapabilities::default(),
>             Implementation::new("mcp-client-rust", "1.0.0"),
>         );
>
>         // `Auto` probes server/discover and falls back to the 2025-11-25
>         // initialize handshake, matching the Python and TypeScript clients.
>         // `serve` alone would only ever do the legacy handshake, under which a
>         // server cannot offer this era's features -- an array-rooted
>         // `outputSchema`, for one, which get_alerts uses.
>         let session = config
>             .serve_with_lifecycle(
>                 process,
>                 ClientLifecycleMode::Auto {
>                     preferred_versions: vec![ProtocolVersion::V_2026_07_28],
>                     legacy_version: Some(ProtocolVersion::V_2025_11_25),
>                 },
>             )
>             .await?;
>
>         let rmcp_tools = session
>             .list_all_tools()
>             .await
>             .context("Unable to list tools from server")?;
>
>         let tool_names: Vec<String> = rmcp_tools
>             .iter()
>             .map(|tool| tool.name.to_string())
>             .collect();
>
>         let protocol_version = session
>             .peer_info()
>             .map(|info| info.protocol_version.to_string())
>             .unwrap_or_else(|| "unknown".to_string());
>         println!("Connected over protocol {protocol_version} with tools: {tool_names:?}");
>
>         // An outputSchema root may be any JSON Schema, not just an object.
>         for tool in &rmcp_tools {
>             let Some(schema) = &tool.output_schema else {
>                 continue;
>             };
>             let schema = Value::Object(schema.as_ref().clone());
>             let validator = Validator::new(&schema).with_context(|| {
>                 format!("Failed to compile output schema of tool {}", tool.name)
>             })?;
>             self.output_schemas.insert(tool.name.to_string(), validator);
>         }
>
>         self.tools = convert_tools(&rmcp_tools);
>         self.session = Some(session);
>         Ok(())
>     }
> ```
>
> Этот метод:
>
> 1. Запускает сервер как дочерний процесс, используя команду и аргументы, указанные в командной строке.
> 2. Называет клиент `mcp-client-rust` через `ClientConfig`.
> 3. Согласовывает протокол с `serve_with_lifecycle` и `ClientLifecycleMode::Auto`, который проверяет `server/discover` на наличие `2026-07-28` и возвращается к рукопожатию `2025-11-25` `initialize`.
> 4. Перечисляет все инструменты, объявленные сервером, и печатает согласованную версию протокола с именами инструментов.
> 5. Компилирует валидатор из `outputSchema` каждого инструмента.
> 6. Преобразует инструменты в форму, используемую в запросах моделей.
>
> Метод `serve` из rmcp выполняет только устаревшее рукопожатие. Режим `Auto` делает доступными функции текущей версии, включая `outputSchema`, корнем которого является массив.
>
> ### Логика обработки запросов
>
> Теперь добавьте основной метод обработки запросов внутри `impl MCPClient`:
>
> ```rust theme={null}
>     async fn process_query(&mut self, query: &str) -> Result<String> {
>         let session = self
>             .session
>             .as_ref()
>             .context("Client is not connected to any server")?;
>
>         let mut messages = vec![Message::user(vec![json!({"type": "text", "text": query})])];
>         let mut final_text = Vec::new();
>
>         // Initial Claude API call with tools
>         let mut content = self.request_model(&messages).await?;
>
>         // Keep calling tools until Claude answers without one, up to a cap.
>         for _ in 0..MAX_TOOL_TURNS {
>             let mut tool_uses = Vec::new();
>             for block in &content {
>                 match block_type(block) {
>                     "text" => {
>                         if let Some(text) = block.get("text").and_then(Value::as_str) {
>                             final_text.push(text.to_string());
>                         }
>                     }
>                     "tool_use" => tool_uses.push(block.clone()),
>                     _ => {}
>                 }
>             }
>
>             if tool_uses.is_empty() {
>                 return Ok(final_text.join("\n"));
>             }
>
>             // Execute every tool call in this response and collect the results
>             let mut tool_results = Vec::new();
>             for tool_use in &tool_uses {
>                 let name = tool_use
>                     .get("name")
>                     .and_then(Value::as_str)
>                     .context("tool_use block has no name")?;
>                 let id = tool_use
>                     .get("id")
>                     .and_then(Value::as_str)
>                     .context("tool_use block has no id")?;
>                 let input = tool_use.get("input").cloned().unwrap_or(json!({}));
>
>                 // Add information about the tool call to final text
>                 final_text.push(format!("[Calling tool {name} with args {input}]"));
>
>                 // Query the MCP server
>                 let mut params = CallToolRequestParams::new(name.to_string());
>                 if let Some(arguments) = input.as_object().cloned() {
>                     params = params.with_arguments(arguments);
>                 }
>                 let tool_result = match session.call_tool(params).await {
>                     Ok(result) => result,
>                     // A rejected call is the model's mistake to correct, so it
>                     // goes back as a failed tool_result rather than ending the
>                     // query. Every tool_use still needs a matching result.
>                     Err(error) => {
>                         final_text.push(format!("[{name} failed: {error}]"));
>                         tool_results.push(json!({
>                             "type": "tool_result",
>                             "tool_use_id": id,
>                             "content": format!("Tool call {name} failed: {error}"),
>                             "is_error": true,
>                         }));
>                         continue;
>                     }
>                 };
>
>                 self.validate_tool_output(name, &tool_result)?;
>
>                 // structured_content is data the application can use directly.
>                 if let Some(Value::Array(items)) = &tool_result.structured_content {
>                     final_text.push(format!("[{name} returned {} items]", items.len()));
>                 }
>
>                 // content is a list of block types; forward only the text ones.
>                 let mut payload = tool_result
>                     .content
>                     .iter()
>                     .filter_map(|block| block.as_text().map(|text| text.text.as_str()))
>                     .collect::<Vec<_>>()
>                     .join("\n");
>
>                 // A structured result SHOULD also carry serialized JSON in a text
>                 // block, but only SHOULD, so fall back to serializing it rather
>                 // than sending the model an empty result.
>                 if payload.is_empty() {
>                     if let Some(structured) = &tool_result.structured_content {
>                         payload = structured.to_string();
>                     }
>                 }
>
>                 tool_results.push(json!({
>                     "type": "tool_result",
>                     "tool_use_id": id,
>                     "content": payload,
>                     "is_error": tool_result.is_error.unwrap_or(false),
>                 }));
>             }
>
>             // Append the assistant's response and all tool results, in one user
>             // message, to the history. Every tool_use needs a matching
>             // tool_result, and the assistant's blocks go back as they arrived.
>             messages.push(Message::assistant(content));
>             messages.push(Message::user(tool_results));
>
>             content = self.request_model(&messages).await?;
>         }
>
>         // The turn cap was hit. Keep the last response's text. If it asked for
>         // more tools, say they were not run.
>         let mut wants_tools = false;
>         for block in &content {
>             match block_type(block) {
>                 "text" => {
>                     if let Some(text) = block.get("text").and_then(Value::as_str) {
>                         final_text.push(text.to_string());
>                     }
>                 }
>                 "tool_use" => wants_tools = true,
>                 _ => {}
>             }
>         }
>         if wants_tools {
>             final_text.push(format!("[Stopped after {MAX_TOOL_TURNS} tool-use turns]"));
>         }
>
>         Ok(final_text.join("\n"))
>     }
> ```
>
> Метод отправляет запрос пользователя Claude с помощью инструментов сервера, а затем зацикливается. Каждый проход собирает текстовые блоки ответа и блоки `tool_use`. Если в ответе не упоминается об использовании инструмента, возвращается собранный текст. В противном случае клиент вызывает каждый запрошенный инструмент через сеанс MCP и создает один блок `tool_result` для каждого `tool_use`. Вызов, который сервер отклоняет, возвращается с установленным `is_error`, поэтому Claude может прочитать сообщение и попробовать что-то еще. Успешный результат сверяется со схемой вывода. Его текстовые блоки объединяются и пересылаются Claude, а когда текстовых блоков нет, вместо них отправляется сериализованный `structured_content`. Если `structured_content` является массивом, клиент печатает количество элементов в качестве примера прямого использования структурированных данных. Блоки помощника добавляются в историю точно по мере их поступления, после чего следует одно пользовательское сообщение, содержащее все результаты инструмента, и отправляется следующий запрос. Цикл останавливается после выполнения `MAX_TOOL_TURNS`. На этом этапе сохраняется текст последнего ответа и добавляется примечание, когда Claude запросил дополнительные инструменты.
>
> ### Отправка запросов модели
>
> Добавьте этот вспомогательный метод внутри `impl MCPClient`:
>
> ```rust theme={null}
>     /// Call Claude with the current history and return the content blocks of
>     /// its reply, untouched. Tools are passed on every call so Claude can keep
>     /// calling them across turns.
>     async fn request_model(&self, messages: &[Message]) -> Result<Vec<Value>> {
>         let api_key = std::env::var("ANTHROPIC_API_KEY").context("ANTHROPIC_API_KEY is not set")?;
>         // The base URL is configurable so the client can point at a local stand-in.
>         let base_url =
>             std::env::var("ANTHROPIC_BASE_URL").unwrap_or_else(|_| ANTHROPIC_API_BASE.to_string());
>
>         let request = MessagesRequest {
>             model: MODEL_ANTHROPIC,
>             max_tokens: MAX_TOKENS,
>             messages,
>             tools: &self.tools,
>         };
>
>         let response = self
>             .http
>             .post(format!("{}/v1/messages", base_url.trim_end_matches('/')))
>             .header("x-api-key", api_key)
>             .header("anthropic-version", ANTHROPIC_VERSION)
>             .json(&request)
>             .send()
>             .await
>             .context("Anthropic request failed")?;
>
>         let status = response.status();
>         let body = response
>             .text()
>             .await
>             .context("Unable to read the Anthropic response")?;
>         if !status.is_success() {
>             bail!("Anthropic request failed with {status}: {body}");
>         }
>
>         let parsed: MessagesResponse =
>             serde_json::from_str(&body).context("Unable to parse the Anthropic response")?;
>         Ok(parsed.content)
>     }
> ```
>
> `request_model` считывает `ANTHROPIC_API_KEY` при каждом вызове и отправляет историю в `/v1/messages` с заголовками `x-api-key` и `anthropic-version`. `ANTHROPIC_BASE_URL` переопределяет конечную точку, что позволяет указать клиенту локальный дублер. Инструменты отправляются при каждом запросе, поэтому Claude может продолжать вызывать их в разные ходы. Статус неудачи становится ошибкой, включающей тело ответа. Блоки содержимого ответа возвращаются нетронутыми.
>
> ### Интерфейс интерактивного чата
>
> Добавьте интерактивный цикл терминала внутри `impl MCPClient`:
>
> ```rust theme={null}
>     async fn chat_loop(&mut self) -> Result<()> {
>         println!("\nMCP Client Started!");
>         println!("Type your queries or 'quit' to exit.");
>
>         let mut stdin = BufReader::new(io::stdin());
>         let mut input = String::new();
>
>         loop {
>             print!("\nQuery: ");
>             std::io::Write::flush(&mut std::io::stdout())?;
>
>             input.clear();
>             if stdin.read_line(&mut input).await? == 0 {
>                 break; // EOF
>             }
>
>             let query = input.trim();
>             if query.eq_ignore_ascii_case("quit") {
>                 break;
>             }
>             if query.is_empty() {
>                 continue;
>             }
>
>             match self.process_query(query).await {
>                 Ok(response) => println!("\n{}", response),
>                 Err(err) => println!("\nError: {:#}", err),
>             }
>         }
>
>         Ok(())
>     }
> ```
>
> Цикл принимает запросы до тех пор, пока пользователь не введет `quit` или не закроет стандартный ввод. Ошибки запроса выводятся без завершения работы клиента. Формат `{:#}` печатает всю контекстную цепочку `anyhow` в одной строке.
>
> ### Очистка
>
> Добавьте этот метод внутрь `impl MCPClient`, чтобы остановить сеанс MCP и дочерний процесс. Закрывающая скобка завершает блок `impl MCPClient`:
>
> ```rust theme={null}
>     async fn cleanup(&mut self) -> Result<()> {
>         if let Some(session) = self.session.take() {
>             let _ = session.cancel().await;
>         }
>         Ok(())
>     }
> }
> ```
>
> ### Основная точка входа
>
> Затем добавьте асинхронную точку входа за пределами блока `impl MCPClient`:
>
> ```rust theme={null}
> #[tokio::main]
> async fn main() -> Result<()> {
>     // .env is optional; the key may come from the environment instead.
>     let _ = dotenvy::dotenv();
>
>     let mut args = std::env::args();
>     let _ = args.next();
>     let server_args: Vec<String> = args.collect();
>
>     if server_args.is_empty() {
>         eprintln!("Usage: cargo run -- <server_script_or_binary> [args...]");
>         std::process::exit(1);
>     }
>
>     let mut client = MCPClient::new()?;
>
>     let result = async {
>         client.connect_to_server(&server_args).await?;
>
>         // Connecting and listing tools needs no credentials; querying them
>         // does. Matching the Python and TypeScript clients, report and exit
>         // rather than failing, so the connection itself can be exercised
>         // without a key.
>         // Empty counts as unset, as it does in the other clients: `KEY= cmd`
>         // is how the smoke test forces this path.
>         if std::env::var("ANTHROPIC_API_KEY").map_or(true, |key| key.is_empty()) {
>             println!(
>                 "\nNo ANTHROPIC_API_KEY found. To query these tools with Claude, set your API key:"
>             );
>             println!("  export ANTHROPIC_API_KEY=your-api-key-here");
>             return Ok(());
>         }
>
>         client.chat_loop().await
>     }
>     .await;
>
>     let cleanup_result = client.cleanup().await;
>
>     result?;
>     cleanup_result?;
>
>     Ok(())
> }
> ```
>
> Точка входа загружает `.env`, когда файл существует, обрабатывает все оставшиеся аргументы командной строки как команду сервера, подключает клиент и обеспечивает выполнение очистки перед выходом. Если `ANTHROPIC_API_KEY` не установлен или пуст, клиент печатает, как установить ключ, и завершает работу после вывода списка инструментов сервера. Это осуществляет соединение MCP без учетных данных.
>
> ### Описание инструментов для модели
>
> Наконец, добавьте эту функцию за пределами блока `impl MCPClient`:
>
> ```rust theme={null}
> fn convert_tools(tools: &[McpTool]) -> Vec<ToolDefinition> {
>     tools
>         .iter()
>         .map(|tool| ToolDefinition {
>             name: tool.name.to_string(),
>             description: tool.description.as_deref().map(str::to_string),
>             input_schema: Value::Object(tool.input_schema.as_ref().clone()),
>         })
>         .collect()
> }
> ```
>
> MCP и API сообщений описывают инструменты с одинаковой информацией в разных типах Rust. `convert_tools` копирует имя, описание и входную схему каждого инструмента MCP в `ToolDefinition`, который сериализуется в форму, ожидаемую параметром `tools`. Описание опускается, если у инструмента его нет.
>
> ### Проверьте весь файл
>
> Перед запуском клиента убедитесь, что элементы в `src/main.rs` размещены в правильной области:
>
> * `new`, `validate_tool_output`, `connect_to_server`, `process_query`, `request_model`, `chat_loop` и `cleanup` — это методы внутри одного блока `impl MCPClient`, который открывается при инициализации клиента и закрывается после `cleanup`.
> * `user` и `assistant` — это методы внутри блока `impl Message`.
> * `block_type`, `main` и `convert_tools` являются функциями вне обоих блоков `impl`.
>
> Rust не требует, чтобы эти элементы располагались в определенном порядке, но методы и свободные функции должны быть помещены в правильную область видимости. Сравните ваш файл с [полным примером `src/main.rs`](https://github.com/modelcontextprotocol/quickstart-resources/blob/main/mcp-client-rust/src/main.rs), затем проверьте, что он компилируется:
>
> ```bash theme={null}
> cargo fmt --check
> cargo check
> ```
>
> ## Запуск клиента
>
> Используйте `cargo run --`, а затем команду, которую вы обычно используете для запуска сервера MCP:
>
> ```bash theme={null}
> # Python server
> cargo run -- python path/to/server.py
>
> # Node.js server
> cargo run -- node path/to/build/index.js
>
> # Executable server
> cargo run -- path/to/server-binary
> ```
>
> Запуск голого `cargo run` без команды сервера выводит сообщение об использовании и завершает работу.
>
> > [!NOTE]
> >
> > Если вы продолжаете [учебник по погоде из краткого руководства по серверу](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/weather-server-rust), сначала создайте сервер, а затем выполните команду, аналогичную: `cargo run -- ../weather-server-rust/target/debug/weather`
>
> Клиент:
>
> 1. Запустите и подключитесь к указанному серверу MCP.
> 2. Распечатайте согласованную версию протокола и инструменты, доступные на этом сервере.
> 3. Начните сеанс интерактивного чата, где вы сможете:
>    * Введите запросы
>    * См. исполнения инструмента
>    * Получить ответы от Claude
>
> При подключении к погодному серверу выводится строка вида:
>
> ```text theme={null}
> Connected over protocol 2026-07-28 with tools: ["get_alerts", "get_forecast"]
> ```
>
> Без `ANTHROPIC_API_KEY` клиент останавливается после этой строки и печатает, как установить ключ.
>
> ## Как это работает
>
> Когда пользователь отправляет запрос:
>
> 1. Клиент отправляет запрос и определения инструментов сервера Claude.
> 2. Claude решает, какие инструменты использовать, если таковые имеются.
> 3. Клиент выполняет каждый запрошенный инструмент через сеанс MCP и проверяет структурированные результаты на соответствие их схемам вывода.
> 4. Результаты инструмента, включая ошибки, отмеченные `is_error`, отправляются обратно Claude вместе с собственными блоками Claude без изменений.
> 5. Шаги 2–4 повторяются до тех пор, пока Claude не ответит без вызова инструмента или не будет достигнута цифра `MAX_TOOL_TURNS`.
> 6. Собранный текст отображается в терминале.
>
> ## Лучшие практики
>
> 1. **Обработка ошибок**
>    * Добавьте контекст к ошибкам на границах API процесса, MCP и модели.
>    * Отправьте отклоненный вызов инструмента обратно Claude как `tool_result` с установленным `is_error`, чтобы каждый `tool_use` получил ответ
>    * Сообщать об отдельных ошибках запроса, не завершая интерактивный сеанс.
> 2. **История разговора**
>    * Помощник по ленте возвращает блоки в том виде, в каком они были получены, включая блоки мышления и их подписи.
>    * Передавайте список инструментов при каждом запросе, чтобы Claude мог продолжать вызывать инструменты в разные ходы.
>    * Ограничить количество оборотов инструмента на один запрос
> 3. **Управление ресурсами**
>    * Всегда отменяйте сеанс MCP во время очистки.
>    * Убедитесь, что очистка выполняется даже в случае сбоя соединения или цикла чата.
>    * Не запускайте второй сервер во время активного сеанса.
> 4. **Безопасность**
>    * Надежно храните ключи API в `.env` или в среде
>    * Проверка результатов структурированного инструмента на соответствие заявленным схемам вывода.
>    * Подключаться только к доверенным серверам и исполняемым командам.
>
> ## Устранение неполадок
>
> ### Проблемы с командами сервера
>
> Аргументы после `cargo run --` должны образовывать полную команду. Интерпретируемым серверным сценариям нужна среда выполнения:
>
> ```bash theme={null}
> # Correct
> cargo run -- python ./server/weather.py
> cargo run -- node ./server/build/index.js
>
> # Incorrect: a Python script is not necessarily executable by itself
> cargo run -- ./server/weather.py
> ```
>
> Если команду не удается найти, используйте ее абсолютный путь или убедитесь, что она доступна в вашем `PATH`.
>
> ### Проблемы с файлом среды
>
> Файл `.env` не является обязательным. Если он отсутствует, клиент считывает `ANTHROPIC_API_KEY` из среды. Когда ключ не установлен или пуст, клиент подключается, распечатывает инструменты сервера и завершает работу с инструкциями по установке ключа. Экспортируйте ключ или создайте `.env` в каталоге, где запускается клиент, который содержит:
>
> ```text theme={null}
> ANTHROPIC_API_KEY=your-api-key-goes-here
> ```
>
> ### Ошибки инструмента и ответов
>
> * `Unable to list tools from server`: убедитесь, что сервер успешно запускается и обменивается данными через stdio.
> * `[... failed: ...]` в выводе: Сервер отклонил вызов инструмента. Сообщение также отправляется Claude как неудачный `tool_result`, поэтому Claude может повторить попытку с другими аргументами.
> * `Tool ... declares an output schema but returned no structured content` или `Structured content from tool ... does not match its output schema`: результат сервера не удовлетворяет его собственному `outputSchema`.
> * `Anthropic request failed with ...`: текст ответа следует за статусом и называет причину, например неверный ключ или недостаточное количество кредитов.
> * `[Stopped after 10 tool-use turns]`: запрос достиг `MAX_TOOL_TURNS`. Увеличьте константу для рабочих процессов, требующих большего количества раундов.

## Следующие шаги

> [card] [Примеры серверов](https://modelcontextprotocol.io/examples.md)
>
> Ознакомьтесь с нашей галереей официальных серверов и реализаций MCP.


Эта документация создана и размещена на [Mintlify](https://mintlify.com), платформе документации для разработчиков.

## Вопросы для самопроверки

1. Как клиент соединяется с локальным сервером и получает список инструментов?
2. Почему модель должна получить результат инструмента после его выполнения?
3. Чем отличаются ответы модели с обычным текстом и с запросом вызова инструмента?
4. Какие сведения нужны клиенту для выбора команды запуска Python- или JavaScript-сервера?
5. Что следует закрыть при завершении работы клиента и почему?
