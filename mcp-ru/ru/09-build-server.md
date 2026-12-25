# Создание сервера MCP

> Начните создавать собственный сервер для использования в Claude Desktop и других клиентах.

В этом руководстве мы создадим простой сервер погоды MCP и подключим его к хосту Claude Desktop.

### Что мы создадим

Мы создадим сервер, который будет использовать два инструмента: `get_alerts` и `get_forecast`. Затем мы подключим сервер к хосту MCP (в данном случае Claude Desktop):

![](https://mintcdn.com/mcp/4ZXF1PrDkEaJvXpn/images/current-weather.png?fit=max\&auto=format\&n=4ZXF1PrDkEaJvXpn\&q=85\&s=dce7b2f8a06c20ba358e4bd2e75fa4c7)

> [!NOTE]
>
> Серверы могут подключаться к любому клиенту. Для простоты мы выбрали Claude Desktop, но у нас также есть руководство по [созданию собственного клиента](https://modelcontextprotocol.io/docs/2026-07-28/develop/build-client.md).

### Основные концепции MCP

Серверы MCP могут предоставлять три основных типа возможностей:

1. **[Ресурсы](https://modelcontextprotocol.io/docs/2026-07-28/learn/server-concepts.md#resources)**: данные в формате файла, которые могут быть прочитаны клиентами (например, ответы API или содержимое файла).
2. **[Инструменты](https://modelcontextprotocol.io/docs/2026-07-28/learn/server-concepts.md#tools)**: Функции, которые могут вызываться из LLM (с одобрения пользователя).
3. **[Промпты](https://modelcontextprotocol.io/docs/2026-07-28/learn/server-concepts.md#prompts)**: предварительно написанные шаблоны, которые помогают пользователям выполнять конкретные задачи.

В этом руководстве основное внимание будет уделено инструментам.

> [tab] Python
>
> Давайте начнем с создания нашего сервера погоды! [Вы можете найти полный код того, что мы будем создавать, здесь.](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/weather-server-python)
>
> ### Что нужно знать
>
> В этом кратком руководстве предполагается, что вы знакомы с:
>
> * Python
> * LLM, такие как Claude
>
> ### Логирование на серверах MCP
>
> При реализации серверов MCP будьте осторожны с ведением журналов:
>
> **Для серверов с транспортом stdio:** Никогда не записывайте в стандартный вывод. Запись в стандартный вывод приведет к повреждению сообщений JSON-RPC и поломке вашего сервера. Функция `print()` по умолчанию записывает данные в стандартный вывод, поэтому не допускайте ее использования на сервере STDIO.
>
> **Для серверов на основе HTTP:** Логи можно писать в стандартный вывод, поскольку он не используется для передачи HTTP-ответов.
>
> ### Лучшие практики
>
> * Используйте модуль `logging` стандартной библиотеки, который записывает в stderr.
> * Создайте отдельный логгер для каждого модуля с помощью `logging.getLogger(__name__)` и вызывайте его из своих инструментов.
>
> ### Короткие примеры
>
> ```python theme={null}
> import logging
>
> logger = logging.getLogger(__name__)
>
> # ❌ Bad (STDIO)
> print("Processing request")
>
> # ✅ Good (STDIO)
> logger.info("Processing request")  # writes to stderr
> ```
>
> ### Системные требования
>
> * Установлен Python 3.10 или более поздней версии.
> * Необходимо использовать [Python MCP SDK](https://github.com/modelcontextprotocol/python-sdk) 2.0.0 или выше (см. [документацию SDK](https://py.sdk.modelcontextprotocol.io/)).
>
> ### Настройка среды
>
> Сначала давайте установим `uv` и настроим наш проект и среду Python:
>
> ```bash macOS/Linux theme={null}
> curl -LsSf https://astral.sh/uv/install.sh | sh
> ```
>
> ```powershell Windows theme={null}
> powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"
> ```
>
> После этого обязательно перезагрузите терминал, чтобы убедиться, что команда `uv` принята.
>
> Теперь создадим и настроим наш проект:
>
> ```bash macOS/Linux theme={null}
> # Create a new directory for our project
> uv init weather
> cd weather
>
> # Create virtual environment and activate it
> uv venv
> source .venv/bin/activate
>
> # Install dependencies
> uv add "mcp[cli]"
>
> # Create our server file
> touch weather.py
> ```
>
> ```powershell Windows theme={null}
> # Create a new directory for our project
> uv init weather
> cd weather
>
> # Create virtual environment and activate it
> uv venv
> .venv\Scripts\activate
>
> # Install dependencies
> uv add mcp[cli]
>
> # Create our server file
> new-item weather.py
> ```
>
> Теперь давайте углубимся в создание вашего сервера.
>
> ## Создание вашего сервера
>
> ### Импорт пакетов и настройка экземпляра
>
> Добавьте это в начало вашего `weather.py`:
>
> ```python theme={null}
> from typing import Any
>
> import httpx2
> from mcp.server import MCPServer
> from mcp.server.mcpserver.exceptions import ToolError
>
> # Initialize MCPServer
> mcp = MCPServer("weather")
>
> # Constants
> NWS_API_BASE = "https://api.weather.gov"
> USER_AGENT = "weather-app/1.0"
> ```
>
> `httpx2` — это HTTP-клиент, от которого зависит сам SDK, поэтому установка `mcp` уже привела к его появлению.
>
> Класс MCPServer использует подсказки типов Python и строки документации для автоматического создания определений инструментов, что упрощает создание и поддержку инструментов MCP.
>
> ### Вспомогательные функции
>
> Далее давайте добавим наши вспомогательные функции для запроса и форматирования данных из API Национальной метеорологической службы:
>
> ```python theme={null}
> async def make_nws_request(url: str) -> dict[str, Any] | None:
>     """Make a request to the NWS API with proper error handling."""
>     headers = {"User-Agent": USER_AGENT, "Accept": "application/geo+json"}
>     async with httpx2.AsyncClient(follow_redirects=True) as client:
>         try:
>             response = await client.get(url, headers=headers, timeout=30.0)
>             response.raise_for_status()
>             return response.json()
>         except Exception:
>             return None
>
>
> def format_alert(feature: dict) -> str:
>     """Format an alert feature into a readable string."""
>     props = feature["properties"]
>     return f"""
> Event: {props.get("event", "Unknown")}
> Area: {props.get("areaDesc", "Unknown")}
> Severity: {props.get("severity", "Unknown")}
> Description: {props.get("description", "No description available")}
> Instructions: {props.get("instruction", "No specific instructions provided")}
> """
> ```
>
> ### Реализация выполнения инструмента
>
> Обработчик выполнения инструмента отвечает за фактическое выполнение логики каждого инструмента. Давайте добавим это:
>
> ```python theme={null}
> @mcp.tool()
> async def get_alerts(state: str) -> str:
>     """Get weather alerts for a US state.
>
>     Args:
>         state: Two-letter US state code (e.g. CA, NY)
>     """
>     url = f"{NWS_API_BASE}/alerts/active/area/{state.upper()}"
>     data = await make_nws_request(url)
>
>     if not data or "features" not in data:
>         raise ToolError("Unable to fetch alerts.")
>
>     if not data["features"]:
>         return "No active alerts for this state."
>
>     alerts = [format_alert(feature) for feature in data["features"]]
>     return "\n---\n".join(alerts)
>
>
> @mcp.tool()
> async def get_forecast(latitude: float, longitude: float) -> str:
>     """Get weather forecast for a location.
>
>     Args:
>         latitude: Latitude of the location
>         longitude: Longitude of the location
>     """
>     # First get the forecast grid endpoint
>     points_url = f"{NWS_API_BASE}/points/{latitude},{longitude}"
>     points_data = await make_nws_request(points_url)
>
>     if not points_data:
>         raise ToolError("Unable to fetch forecast data for this location.")
>
>     # Get the forecast URL from the points response
>     forecast_url = points_data["properties"]["forecast"]
>     forecast_data = await make_nws_request(forecast_url)
>
>     if not forecast_data:
>         raise ToolError("Unable to fetch detailed forecast.")
>
>     # Format the periods into a readable forecast
>     periods = forecast_data["properties"]["periods"]
>     if not periods:
>         raise ToolError("No forecast periods available.")
>
>     forecasts = []
>     for period in periods[:5]:  # Only show next 5 periods
>         forecast = f"""
> {period["name"]}:
> Temperature: {period["temperature"]}°{period["temperatureUnit"]}
> Wind: {period["windSpeed"]} {period["windDirection"]}
> Forecast: {period["detailedForecast"]}
> """
>         forecasts.append(forecast)
>
>     return "\n---\n".join(forecasts)
> ```
>
> ### Запуск сервера
>
> Наконец, давайте инициализируем и запустим сервер:
>
> ```python theme={null}
> if __name__ == "__main__":
>     mcp.run(transport="stdio")
> ```
>
> Ваш сервер готов! Запустите `uv run weather.py`, чтобы запустить сервер MCP, который будет прослушивать сообщения от хостов MCP.
>
> Давайте теперь проверим ваш сервер на существующем хосте MCP, Claude Desktop.
>
> ## Тестирование вашего сервера с помощью Claude Desktop
>
> Прежде всего убедитесь, что у вас установлен Claude Desktop. [Вы можете установить последнюю версию здесь.](https://claude.ai/download) Если у вас уже есть Claude для рабочего стола, **убедитесь, что она обновлена до последней версии.**
>
> Нам нужно настроить Claude для рабочего стола для любого сервера MCP, который вы хотите использовать. Для этого откройте конфигурацию приложения Claude для настольного компьютера по адресу `~/Library/Application Support/Claude/claude_desktop_config.json` в текстовом редакторе. Обязательно создайте файл, если он не существует.
>
> Например, если у вас установлен [VS Code](https://code.visualstudio.com/):
>
> ```bash Linux theme={null}
> code ~/.config/Claude/claude_desktop_config.json
> ```
>
> ```bash macOS theme={null}
> code ~/Library/Application\ Support/Claude/claude_desktop_config.json
> ```
>
> ```powershell Windows theme={null}
> code $env:AppData\Claude\claude_desktop_config.json
> ```
>
> Затем вы добавите свои серверы в ключ `mcpServers`. Элементы пользовательского интерфейса MCP будут отображаться в Claude Desktop только в том случае, если хотя бы один сервер настроен правильно.
>
> В этом случае мы добавим наш единственный сервер погоды следующим образом:
>
> ```json macOS/Linux theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "uv",
>       "args": [
>         "--directory",
>         "/ABSOLUTE/PATH/TO/PARENT/FOLDER/weather",
>         "run",
>         "weather.py"
>       ]
>     }
>   }
> }
> ```
>
> ```json Windows theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "uv",
>       "args": [
>         "--directory",
>         "C:\\ABSOLUTE\\PATH\\TO\\PARENT\\FOLDER\\weather",
>         "run",
>         "weather.py"
>       ]
>     }
>   }
> }
> ```
>
> > [!WARNING]
> >
> > Возможно, вам придется указать полный путь к исполняемому файлу `uv` в поле `command`. Вы можете получить это, запустив `which uv` в macOS/Linux или `where uv` в Windows.
>
> > [!NOTE]
> >
> > Убедитесь, что вы указали абсолютный путь к вашему серверу. Вы можете получить это, запустив `pwd` в macOS/Linux или `cd` в командной строке Windows. В Windows не забудьте использовать двойную обратную косую черту (`\\`) или прямую косую черту (`/`) в пути JSON.
>
> Это сообщает Claude для рабочего стола:
>
> 1. Есть сервер MCP с именем «погода».
> 2. Чтобы запустить его, запустив `uv --directory /ABSOLUTE/PATH/TO/PARENT/FOLDER/weather run weather.py`
>
> Сохраните файл и перезапустите **Claude для Desktop**.

> [tab] TypeScript
>
> Давайте начнем с создания нашего сервера погоды! [Вы можете найти полный код того, что мы будем создавать, здесь.](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/weather-server-typescript)
>
> ### Что нужно знать
>
> В этом кратком руководстве предполагается, что вы знакомы с:
>
> * TypeScript
> * LLM, такие как Claude
>
> ### Логирование на серверах MCP
>
> При реализации серверов MCP будьте осторожны с ведением журналов:
>
> **Для серверов с транспортом stdio:** Никогда не используйте `console.log()`, поскольку по умолчанию он записывает в стандартный вывод (stdout). Запись в стандартный вывод приведет к повреждению сообщений JSON-RPC и поломке вашего сервера.
>
> **Для серверов на основе HTTP: ** Логи можно писать в стандартный вывод, поскольку он не используется для передачи HTTP-ответов.
>
> ### Лучшие практики
>
> * Используйте `console.error()`, который записывает в stderr, или используйте библиотеку журналирования, которая записывает в stderr или файлы.
>
> ### Короткие примеры
>
> ```javascript theme={null}
> // ❌ Bad (STDIO)
> console.log("Server started");
>
> // ✅ Good (STDIO)
> console.error("Server started"); // stderr is safe
> ```
>
> ### Системные требования
>
> Для TypeScript убедитесь, что у вас установлена последняя версия Node.
>
> ### Настройка среды
>
> Сначала давайте установим Node.js и npm, если вы еще этого не сделали. Вы можете скачать их с [nodejs.org](https://nodejs.org/).
> Проверьте установку Node.js:
>
> ```bash theme={null}
> node --version
> npm --version
> ```
>
> Для этого руководства вам понадобится Node.js версии 20 или выше.
>
> Теперь давайте создадим и настроим наш проект:
>
> ```bash macOS/Linux theme={null}
> # Create a new directory for our project
> mkdir weather
> cd weather
>
> # Initialize a new npm project
> npm init -y
>
> # Install dependencies
> npm install @modelcontextprotocol/server zod
> npm install -D @types/node typescript
>
> # Create our files
> mkdir src
> touch src/index.ts
> ```
>
> ```powershell Windows theme={null}
> # Create a new directory for our project
> md weather
> cd weather
>
> # Initialize a new npm project
> npm init -y
>
> # Install dependencies
> npm install @modelcontextprotocol/server zod
> npm install -D @types/node typescript
>
> # Create our files
> md src
> new-item src\index.ts
> ```
>
> Обновите package.json, добавив тип: «модуль» и скрипт сборки:
>
> ```json package.json theme={null}
> {
>   "type": "module",
>   "bin": {
>     "weather": "./build/index.js"
>   },
>   "scripts": {
>     "build": "tsc && node -e \"require('fs').chmodSync('build/index.js', '755')\""
>   },
>   "files": ["build"]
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
>     "rootDir": "./src",
>     "strict": true,
>     "esModuleInterop": true,
>     "skipLibCheck": true,
>     "forceConsistentCasingInFileNames": true
>   },
>   "include": ["src/**/*"],
>   "exclude": ["node_modules"]
> }
> ```
>
> Теперь давайте углубимся в создание вашего сервера.
>
> ## Создание вашего сервера
>
> ### Импорт пакетов и настройка констант
>
> Добавьте это в начало вашего `src/index.ts`:
>
> ```typescript theme={null}
> import { McpServer } from "@modelcontextprotocol/server";
> import { serveStdio } from "@modelcontextprotocol/server/stdio";
> import { z } from "zod";
>
> const NWS_API_BASE = "https://api.weather.gov";
> const USER_AGENT = "weather-app/1.0";
> ```
>
> ### Вспомогательные функции
>
> Далее давайте добавим наши вспомогательные функции для запроса и форматирования данных из API Национальной метеорологической службы:
>
> ```typescript theme={null}
> // Helper function for making NWS API requests
> async function makeNWSRequest<T>(url: string): Promise<T | null> {
>   const headers = {
>     "User-Agent": USER_AGENT,
>     Accept: "application/geo+json",
>   };
>
>   try {
>     const response = await fetch(url, { headers });
>     if (!response.ok) {
>       throw new Error(`HTTP error! status: ${response.status}`);
>     }
>     return (await response.json()) as T;
>   } catch (error) {
>     console.error("Error making NWS request:", error);
>     return null;
>   }
> }
>
> interface AlertFeature {
>   properties: {
>     event?: string;
>     areaDesc?: string;
>     severity?: string;
>     status?: string;
>     headline?: string;
>   };
> }
>
> // Format alert data
> function formatAlert(feature: AlertFeature): string {
>   const props = feature.properties;
>   return [
>     `Event: ${props.event || "Unknown"}`,
>     `Area: ${props.areaDesc || "Unknown"}`,
>     `Severity: ${props.severity || "Unknown"}`,
>     `Status: ${props.status || "Unknown"}`,
>     `Headline: ${props.headline || "No headline"}`,
>     "---",
>   ].join("\n");
> }
>
> interface ForecastPeriod {
>   name?: string;
>   temperature?: number;
>   temperatureUnit?: string;
>   windSpeed?: string;
>   windDirection?: string;
>   shortForecast?: string;
> }
>
> interface AlertsResponse {
>   features: AlertFeature[];
> }
>
> interface PointsResponse {
>   properties: {
>     forecast?: string;
>   };
> }
>
> interface ForecastResponse {
>   properties: {
>     periods: ForecastPeriod[];
>   };
> }
> ```
>
> ### Реализация выполнения инструмента
>
> Обработчик выполнения инструмента отвечает за фактическое выполнение логики каждого инструмента. Давайте добавим его в функцию `createServer()`, которая создает экземпляр сервера и регистрирует на нем оба инструмента:
>
> ```typescript theme={null}
> // Build a server instance and register its tools. serveStdio calls this
> // whenever it needs an instance, so every call must return a fresh one.
> function createServer() {
>   const server = new McpServer({
>     name: "weather",
>     version: "1.0.0",
>   });
>
>   server.registerTool(
>     "get_alerts",
>     {
>       description: "Get weather alerts for a state",
>       inputSchema: z.object({
>         state: z
>           .string()
>           .length(2)
>           .describe("Two-letter state code (e.g. CA, NY)"),
>       }),
>     },
>     async ({ state }) => {
>       const stateCode = state.toUpperCase();
>       const alertsUrl = `${NWS_API_BASE}/alerts/active?area=${stateCode}`;
>       const alertsData = await makeNWSRequest<AlertsResponse>(alertsUrl);
>
>       if (!alertsData) {
>         return {
>           content: [
>             {
>               type: "text",
>               text: "Failed to retrieve alerts data",
>             },
>           ],
>           isError: true,
>         };
>       }
>
>       const features = alertsData.features || [];
>       if (!features.length) {
>         return {
>           content: [
>             {
>               type: "text",
>               text: `No active alerts for ${stateCode}`,
>             },
>           ],
>         };
>       }
>
>       const formattedAlerts = features.map(formatAlert);
>       const alertsText = `Active alerts for ${stateCode}:\n\n${formattedAlerts.join("\n")}`;
>
>       return {
>         content: [
>           {
>             type: "text",
>             text: alertsText,
>           },
>         ],
>       };
>     },
>   );
>
>   server.registerTool(
>     "get_forecast",
>     {
>       description: "Get weather forecast for a location",
>       inputSchema: z.object({
>         latitude: z
>           .number()
>           .min(-90)
>           .max(90)
>           .describe("Latitude of the location"),
>         longitude: z
>           .number()
>           .min(-180)
>           .max(180)
>           .describe("Longitude of the location"),
>       }),
>     },
>     async ({ latitude, longitude }) => {
>       // Get grid point data
>       const pointsUrl = `${NWS_API_BASE}/points/${latitude.toFixed(4)},${longitude.toFixed(4)}`;
>       const pointsData = await makeNWSRequest<PointsResponse>(pointsUrl);
>
>       if (!pointsData) {
>         return {
>           content: [
>             {
>               type: "text",
>               text: `Failed to retrieve grid point data for coordinates: ${latitude}, ${longitude}. This location may not be supported by the NWS API (only US locations are supported).`,
>             },
>           ],
>           isError: true,
>         };
>       }
>
>       const forecastUrl = pointsData.properties?.forecast;
>       if (!forecastUrl) {
>         return {
>           content: [
>             {
>               type: "text",
>               text: "Failed to get forecast URL from grid point data",
>             },
>           ],
>           isError: true,
>         };
>       }
>
>       // Get forecast data
>       const forecastData = await makeNWSRequest<ForecastResponse>(forecastUrl);
>       if (!forecastData) {
>         return {
>           content: [
>             {
>               type: "text",
>               text: "Failed to retrieve forecast data",
>             },
>           ],
>           isError: true,
>         };
>       }
>
>       const periods = forecastData.properties?.periods || [];
>       if (periods.length === 0) {
>         return {
>           content: [
>             {
>               type: "text",
>               text: "No forecast periods available",
>             },
>           ],
>           isError: true,
>         };
>       }
>
>       // Format forecast periods
>       const formattedForecast = periods.map((period: ForecastPeriod) =>
>         [
>           `${period.name || "Unknown"}:`,
>           `Temperature: ${period.temperature ?? "Unknown"}°${period.temperatureUnit || "F"}`,
>           `Wind: ${period.windSpeed || "Unknown"} ${period.windDirection || ""}`,
>           `${period.shortForecast || "No forecast available"}`,
>           "---",
>         ].join("\n"),
>       );
>
>       const forecastText = `Forecast for ${latitude}, ${longitude}:\n\n${formattedForecast.join("\n")}`;
>
>       return {
>         content: [
>           {
>             type: "text",
>             text: forecastText,
>           },
>         ],
>       };
>     },
>   );
>
>   return server;
> }
> ```
>
> ### Запуск сервера
>
> Наконец, обслуживаем сервер через stdio:
>
> ```typescript theme={null}
> serveStdio(createServer, {
>   onerror: (error) => console.error("Weather MCP Server error:", error),
> });
> console.error("Weather MCP Server running on stdio");
> ```
>
> `serveStdio` согласовывает версию протокола с каждым клиентом, поэтому один и тот же сервер отвечает как клиентам 2026-07-28, так и клиентам, которые все еще открываются с помощью рукопожатия `initialize` эпохи 2025 года. Он вызывает `createServer()` всякий раз, когда ему нужен экземпляр, в том числе один раз для проверки `server/discover`, которая отбрасывается, если клиент возвращается к `initialize`, поэтому фабрика возвращает новый `McpServer` при каждом вызове. Подключение сервера вручную с помощью `server.connect(new StdioServerTransport())` по-прежнему компилируется, но сервер, запущенный таким образом, обслуживает только клиентов эпохи 2025 года.
>
> Обязательно запустите `npm run build`, чтобы собрать свой сервер! Это очень важный шаг для подключения вашего сервера.
>
> Чтобы проверить, что сервер отвечает клиентам 2026-07-28, перечислите его инструменты с помощью [Inspector CLI](https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector/cli.md) в `modern` [эра протокола](https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector/protocol-eras.md):
>
> ```bash theme={null}
> npx @modelcontextprotocol/inspector --cli node build/index.js --protocol-era modern --method tools/list
> ```
>
> Инспектор по умолчанию использует эпоху `legacy`, которая выполняет только рукопожатие эпохи 2025 года, поэтому запустите ту же команду еще раз с помощью `--protocol-era legacy`. Оба запуска имеют список `get_alerts` и `get_forecast`.
>
> Давайте теперь проверим ваш сервер на существующем хосте MCP, Claude Desktop.
>
> ## Тестирование вашего сервера с помощью Claude Desktop
>
> Сначала убедитесь, что у вас установлен Claude Desktop. [Вы можете установить последнюю версию здесь.](https://claude.ai/download) Если у вас уже есть Claude для рабочего стола, **убедитесь, что она обновлена до последней версии.**
>
> Нам нужно настроить Claude для рабочего стола для любого сервера MCP, который вы хотите использовать. Для этого откройте конфигурацию приложения Claude для настольного компьютера по адресу `~/Library/Application Support/Claude/claude_desktop_config.json` в текстовом редакторе. Обязательно создайте файл, если он не существует.
>
> Например, если у вас установлен [VS Code](https://code.visualstudio.com/):
>
> ```bash Linux theme={null}
> code ~/.config/Claude/claude_desktop_config.json
> ```
>
> ```bash macOS theme={null}
> code ~/Library/Application\ Support/Claude/claude_desktop_config.json
> ```
>
> ```powershell Windows theme={null}
> code $env:AppData\Claude\claude_desktop_config.json
> ```
>
> Затем вы добавите свои серверы в ключ `mcpServers`. Элементы пользовательского интерфейса MCP будут отображаться в Claude Desktop только в том случае, если хотя бы один сервер настроен правильно.
>
> В этом случае мы добавим наш единственный сервер погоды следующим образом:
>
> ```json macOS/Linux theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "node",
>       "args": ["/ABSOLUTE/PATH/TO/PARENT/FOLDER/weather/build/index.js"]
>     }
>   }
> }
> ```
>
> ```json Windows theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "node",
>       "args": ["C:\\PATH\\TO\\PARENT\\FOLDER\\weather\\build\\index.js"]
>     }
>   }
> }
> ```
>
> Это сообщает Claude для рабочего стола:
>
> 1. Есть сервер MCP с именем «погода».
> 2. Запустите его, запустив `node /ABSOLUTE/PATH/TO/PARENT/FOLDER/weather/build/index.js`.
>
> Сохраните файл и перезапустите **Claude для Desktop**.

> [tab] Java
>
> > [!NOTE]
> >
> > Этот сервер использует протокол MCP версии 2025-11-25, поддерживаемый последней стабильной версией Java SDK. Клиенты, которые также поддерживают эту версию, могут подключиться к ней, но клиенты, поддерживающие только 28 июля 2026 г., не могут. См. раздел [обратная совместимость](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning.md#backward-compatibility-with-initialization-based-versions).
>
> > [!NOTE]
> >
> > Это демонстрационная версия быстрого запуска, основанная на автоматической настройке Spring AI MCP и средствах запуска загрузки.
> > Чтобы узнать, как создавать синхронизированные и асинхронные серверы MCP вручную, обратитесь к документации [Java SDK Server](https://java.sdk.modelcontextprotocol.io/).
>
> Давайте начнем с создания нашего сервера погоды!
> [Вы можете найти полный код того, что мы будем создавать здесь.](https://github.com/spring-projects/spring-ai-examples/tree/main/model-context-protocol/weather/starter-stdio-server)
>
> Для получения дополнительной информации см. справочную документацию [MCP Server Boot Starter](https://docs.spring.io/spring-ai/reference/api/mcp/mcp-server-boot-starter-docs.html).
> Для ручной реализации сервера MCP обратитесь к [документации по Java SDK сервера MCP](https://java.sdk.modelcontextprotocol.io/).
>
> ### Логирование на серверах MCP
>
> При реализации серверов MCP будьте осторожны с ведением журналов:
>
> **Для серверов с транспортом stdio:** Никогда не используйте `System.out.println()` или `System.out.print()`, поскольку они записывают данные в стандартный вывод (stdout). Запись в стандартный вывод приведет к повреждению сообщений JSON-RPC и поломке вашего сервера.
>
> **Для серверов на базе HTTP:** Логи можно писать в стандартный вывод, поскольку он не используется для передачи HTTP-ответов.
>
> ### Лучшие практики
>
> * Используйте библиотеку журналирования, которая записывает данные в stderr или файлы.
> * Убедитесь, что никакая настроенная библиотека журналирования не будет записывать данные на стандартный вывод.
>
> ### Системные требования
>
> * Установлена Java 17 или более поздняя версия.
> * [Spring Boot 4.1.x](https://docs.spring.io/spring-boot/installing.html) или выше
>
> ### Настройка среды
>
> Используйте [Spring Initializer](https://start.spring.io/) для загрузки проекта.
>
> Вам нужно будет добавить следующие зависимости:
>
> ```xml Maven theme={null}
> <dependencies>
>       <dependency>
>           <groupId>org.springframework.ai</groupId>
>           <artifactId>spring-ai-starter-mcp-server</artifactId>
>       </dependency>
>
>       <dependency>
>           <groupId>org.springframework</groupId>
>           <artifactId>spring-web</artifactId>
>       </dependency>
> </dependencies>
> ```
>
> ```groovy Gradle theme={null}
> dependencies {
>   implementation "org.springframework.ai:spring-ai-starter-mcp-server"
>   implementation "org.springframework:spring-web"
> }
> ```
>
> Затем настройте свое приложение, задав свойства приложения:
>
> ```bash application.properties theme={null}
> spring.main.bannerMode=off
> logging.pattern.console=
> ```
>
> ```yaml application.yml theme={null}
> logging:
>   pattern:
>     console:
> spring:
>   main:
>     banner-mode: off
> ```
>
> В [Свойства конфигурации сервера](https://docs.spring.io/spring-ai/reference/api/mcp/mcp-server-boot-starter-docs.html#_configuration_properties) документированы все доступные свойства.
>
> Теперь давайте углубимся в создание вашего сервера.
>
> ## Создание вашего сервера
>
> ### Метеослужба
>
> Давайте реализуем [WeatherService.java](https://github.com/spring-projects/spring-ai-examples/blob/main/model-context-protocol/weather/starter-stdio-server/src/main/java/org/springframework/ai/mcp/sample/server/WeatherService.java), который использует клиент REST для запроса данных из API Национальной метеорологической службы:
>
> ```java theme={null}
> @Service
> public class WeatherService {
>
> 	private final RestClient restClient;
>
> 	public WeatherService() {
> 		this.restClient = RestClient.builder()
> 			.baseUrl("https://api.weather.gov")
> 			.defaultHeader("Accept", "application/geo+json")
> 			.defaultHeader("User-Agent", "WeatherApiClient/1.0 (your@email.com)")
> 			.build();
> 	}
>
>   @Tool(description = "Get weather forecast for a specific latitude/longitude")
>   public String getWeatherForecastByLocation(
>       double latitude,   // Latitude coordinate
>       double longitude   // Longitude coordinate
>   ) {
>       // Returns detailed forecast including:
>       // - Temperature and unit
>       // - Wind speed and direction
>       // - Detailed forecast description
>   }
>
>   @Tool(description = "Get weather alerts for a US state")
>   public String getAlerts(
>       @ToolParam(description = "Two-letter US state code (e.g. CA, NY)") String state
>   ) {
>       // Returns active alerts including:
>       // - Event type
>       // - Affected area
>       // - Severity
>       // - Description
>       // - Safety instructions
>   }
>
>   // ......
> }
> ```
>
> Аннотация `@Service` автоматически зарегистрирует службу в контексте вашего приложения.
> Аннотация Spring AI `@Tool` упрощает создание и поддержку инструментов MCP.
>
> В ходе автоматической настройки эти инструменты автоматически зарегистрируются на сервере MCP.
>
> ### Создайте загрузочное приложение
>
> ```java theme={null}
> @SpringBootApplication
> public class McpServerApplication {
>
> 	public static void main(String[] args) {
> 		SpringApplication.run(McpServerApplication.class, args);
> 	}
>
> 	@Bean
> 	public ToolCallbackProvider weatherTools(WeatherService weatherService) {
> 		return  MethodToolCallbackProvider.builder().toolObjects(weatherService).build();
> 	}
> }
> ```
>
> Использует утилиты `MethodToolCallbackProvider` для преобразования методов `@Tool` в действенные обратные вызовы, используемые сервером MCP.
>
> ### Запуск сервера
>
> Наконец, давайте соберем сервер:
>
> ```bash theme={null}
> ./mvnw clean install
> ```
>
> В результате будет создан файл `mcp-weather-stdio-server-0.0.1-SNAPSHOT.jar` в папке `target`.
>
> Давайте теперь проверим ваш сервер на существующем хосте MCP, Claude Desktop.
>
> ## Тестирование вашего сервера с помощью Claude Desktop
>
> Прежде всего убедитесь, что у вас установлен Claude Desktop.
> [Вы можете установить последнюю версию здесь.](https://claude.ai/download) Если у вас уже есть Claude для рабочего стола, **убедитесь, что она обновлена до последней версии.**
>
> Нам нужно настроить Claude для рабочего стола для любого сервера MCP, который вы хотите использовать.
> Для этого откройте конфигурацию приложения Claude Desktop по адресу `~/Library/Application Support/Claude/claude_desktop_config.json` в текстовом редакторе.
> Обязательно создайте файл, если он не существует.
>
> Например, если у вас установлен [VS Code](https://code.visualstudio.com/):
>
> ```bash Linux theme={null}
> code ~/.config/Claude/claude_desktop_config.json
> ```
>
> ```bash macOS theme={null}
> code ~/Library/Application\ Support/Claude/claude_desktop_config.json
> ```
>
> ```powershell Windows theme={null}
> code $env:AppData\Claude\claude_desktop_config.json
> ```
>
> Затем вы добавите свои серверы в ключ `mcpServers`.
> Элементы пользовательского интерфейса MCP будут отображаться в Claude Desktop только в том случае, если хотя бы один сервер настроен правильно.
>
> В этом случае мы добавим наш единственный сервер погоды следующим образом:
>
> ```json macOS/Linux theme={null}
> {
>   "mcpServers": {
>     "spring-ai-mcp-weather": {
>       "command": "java",
>       "args": [
>         "-Dspring.ai.mcp.server.stdio=true",
>         "-jar",
>         "/ABSOLUTE/PATH/TO/PARENT/FOLDER/mcp-weather-stdio-server-0.0.1-SNAPSHOT.jar"
>       ]
>     }
>   }
> }
> ```
>
> ```json Windows theme={null}
> {
>   "mcpServers": {
>     "spring-ai-mcp-weather": {
>       "command": "java",
>       "args": [
>         "-Dspring.ai.mcp.server.stdio=true",
>         "-jar",
>         "C:\\ABSOLUTE\\PATH\\TO\\PARENT\\FOLDER\\mcp-weather-stdio-server-0.0.1-SNAPSHOT.jar"
>       ]
>     }
>   }
> }
> ```
>
> > [!NOTE]
> >
> > Убедитесь, что вы указали абсолютный путь к вашему серверу.
>
> Это сообщает Claude для рабочего стола:
>
> 1. Есть MCP-сервер под названием «spring-ai-mcp-weather».
> 2. Чтобы запустить его, запустив `java -Dspring.ai.mcp.server.stdio=true -jar /ABSOLUTE/PATH/TO/PARENT/FOLDER/mcp-weather-stdio-server-0.0.1-SNAPSHOT.jar`
>
> Сохраните файл и перезапустите **Claude для Desktop**.
>
> ## Тестирование вашего сервера с помощью Java-клиента
>
> ### Создайте клиент MCP вручную.
>
> Используйте `McpClient` для подключения к серверу:
>
> ```java theme={null}
> var stdioParams = ServerParameters.builder("java")
>   .args("-Dspring.ai.mcp.server.stdio=true", "-jar", "/ABSOLUTE/PATH/TO/PARENT/FOLDER/mcp-weather-stdio-server-0.0.1-SNAPSHOT.jar")
>   .build();
>
> var stdioTransport = new StdioClientTransport(stdioParams, McpJsonDefaults.getMapper());
>
> var mcpClient = McpClient.sync(stdioTransport).build();
>
> mcpClient.initialize();
>
> ListToolsResult toolsList = mcpClient.listTools();
>
> CallToolResult weather = mcpClient.callTool(
>   new CallToolRequest("getWeatherForecastByLocation",
>       Map.of("latitude", 47.6062, "longitude", -122.3321)));
>
> CallToolResult alert = mcpClient.callTool(
>   new CallToolRequest("getAlerts", Map.of("state", "NY")));
>
> mcpClient.closeGracefully();
> ```
>
> ### Использовать программу запуска клиента MCP
>
> Создайте новое приложение для запуска загрузки, используя зависимость `spring-ai-starter-mcp-client`:
>
> ```xml theme={null}
> <dependency>
>     <groupId>org.springframework.ai</groupId>
>     <artifactId>spring-ai-starter-mcp-client</artifactId>
> </dependency>
> ```
>
> и установите свойство `spring.ai.mcp.client.stdio.servers-configuration`, чтобы оно указывало на ваш `claude_desktop_config.json`.
> Вы можете повторно использовать существующую конфигурацию Anthropic Desktop:
>
> ```properties theme={null}
> spring.ai.mcp.client.stdio.servers-configuration=file:PATH/TO/claude_desktop_config.json
> ```
>
> При запуске клиентского приложения функция автоматической настройки автоматически создаст клиентов MCP из файла claude\_desktop\_config.json.
>
> Для получения дополнительной информации см. справочную документацию [Стартеры загрузки клиента MCP](https://docs.spring.io/spring-ai/reference/api/mcp/mcp-client-boot-starter-docs.html).
>
> ## Дополнительные примеры Java MCP-сервера
>
> [starter-webflux-server](https://github.com/spring-projects/spring-ai-examples/tree/main/model-context-protocol/weather/starter-webflux-server) демонстрирует, как создать MCP-сервер на основе HTTP с помощью WebFlux starter.
> Установите свойство `spring.ai.mcp.server.protocol=STREAMABLE` для обслуживания через потоковый HTTP.
> В нем показано, как определить и зарегистрировать инструменты, ресурсы и подсказки MCP, используя возможности автоматической настройки Spring Boot.

> [tab] Kotlin
>
> > [!NOTE]
> >
> > Этот сервер использует протокол MCP версии 2025-11-25, поддерживаемый последней стабильной версией Kotlin SDK. Клиенты, которые также поддерживают эту версию, могут подключиться к ней, но клиенты, поддерживающие только 28 июля 2026 г., не могут. См. раздел [обратная совместимость](https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning.md#backward-compatibility-with-initialization-based-versions).
>
> Давайте начнем с создания нашего сервера погоды! [Вы можете найти полный код того, что мы будем создавать, здесь.](https://github.com/modelcontextprotocol/kotlin-sdk/tree/main/samples/weather-stdio-server)
>
> ### Что нужно знать
>
> В этом кратком руководстве предполагается, что вы знакомы с:
>
> * Котлин
> * LLM, такие как Claude
>
> ### Логирование на серверах MCP
>
> При реализации серверов MCP будьте осторожны с ведением журналов:
>
> **Для серверов с транспортом stdio:** Никогда не используйте `println()`, поскольку по умолчанию он записывает в стандартный вывод (stdout). Запись в стандартный вывод приведет к повреждению сообщений JSON-RPC и поломке вашего сервера.
>
> **Для серверов на основе HTTP:** Логи можно писать в стандартный вывод, поскольку он не используется для передачи HTTP-ответов.
>
> ### Лучшие практики
>
> * Используйте библиотеку журналирования, которая записывает в stderr или файлы.
>
> ### Системные требования
>
> * JDK 17 или более поздней версии.
>
> ### Настройка среды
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
> mkdir weather
> cd weather
>
> # Initialize a new kotlin project
> gradle init
> ```
>
> ```powershell Windows theme={null}
> # Create a new directory for our project
> md weather
> cd weather
>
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
> val slf4jVersion = "2.0.17"
>
> plugins {
>     kotlin("jvm") version "2.3.20"
>     kotlin("plugin.serialization") version "2.3.20"
>     id("com.gradleup.shadow") version "8.3.9"
>     application
> }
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
>     implementation("io.ktor:ktor-client-content-negotiation:$ktorVersion")
>     implementation("io.ktor:ktor-serialization-kotlinx-json:$ktorVersion")
>     implementation("io.ktor:ktor-client-cio:$ktorVersion")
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
> Теперь давайте углубимся в создание вашего сервера.
>
> ## Создание вашего сервера
>
> ### Настройка экземпляра
>
> Добавьте функцию инициализации сервера:
>
> ```kotlin theme={null}
> fun runMcpServer() {
>     val server = Server(
>         Implementation(
>             name = "weather",
>             version = "1.0.0",
>         ),
>         ServerOptions(
>             capabilities = ServerCapabilities(tools = ServerCapabilities.Tools(listChanged = true)),
>         ),
>     )
>
>     // register tools on server here
>
>     val transport = StdioServerTransport(
>         System.`in`.asInput(),
>         System.out.asSink().buffered(),
>     )
>
>     runBlocking {
>         val session = server.createSession(transport)
>         val done = Job()
>         session.onClose {
>             done.complete()
>         }
>         done.join()
>     }
> }
> ```
>
> ### Вспомогательные функции Weather API
>
> Далее давайте добавим функции и классы данных для запроса и преобразования ответов из API Национальной метеорологической службы:
>
> ```kotlin theme={null}
> val httpClient = HttpClient(CIO) {
>     defaultRequest {
>         url("https://api.weather.gov")
>         headers {
>             append("Accept", "application/geo+json")
>             append("User-Agent", "WeatherApiClient/1.0")
>         }
>         contentType(ContentType.Application.Json)
>     }
>     install(ContentNegotiation) {
>         json(Json { ignoreUnknownKeys = true })
>     }
> }
>
> // Extension function to fetch weather alerts for a given state
> suspend fun HttpClient.getAlerts(state: String): List<String> {
>     val alerts = this.get("/alerts/active/area/${state.uppercase()}").body<AlertsResponse>()
>     return alerts.features.map { feature ->
>         """
>             Event: ${feature.properties.event}
>             Area: ${feature.properties.areaDesc}
>             Severity: ${feature.properties.severity}
>             Status: ${feature.properties.status}
>             Headline: ${feature.properties.headline}
>         """.trimIndent()
>     }
> }
>
> // Extension function to fetch forecast information for given latitude and longitude
> suspend fun HttpClient.getForecast(latitude: Double, longitude: Double): List<String> {
>     val points = this.get("/points/$latitude,$longitude").body<PointsResponse>()
>     val forecastUrl = points.properties.forecast ?: error("No forecast URL available")
>     val forecast = this.get(forecastUrl).body<ForecastResponse>()
>     return forecast.properties.periods.map { period ->
>         """
>             ${period.name}:
>             Temperature: ${period.temperature}°${period.temperatureUnit}
>             Wind: ${period.windSpeed} ${period.windDirection}
>             ${period.shortForecast}
>         """.trimIndent()
>     }
> }
>
> @Serializable
> data class PointsResponse(val properties: PointsProperties)
>
> @Serializable
> data class PointsProperties(val forecast: String? = null)
>
> @Serializable
> data class ForecastResponse(val properties: ForecastProperties)
>
> @Serializable
> data class ForecastProperties(val periods: List<ForecastPeriod> = emptyList())
>
> @Serializable
> data class ForecastPeriod(
>     val name: String? = null,
>     val temperature: Int? = null,
>     val temperatureUnit: String? = null,
>     val windSpeed: String? = null,
>     val windDirection: String? = null,
>     val shortForecast: String? = null,
> )
>
> @Serializable
> data class AlertsResponse(val features: List<AlertFeature> = emptyList())
>
> @Serializable
> data class AlertFeature(val properties: AlertProperties)
>
> @Serializable
> data class AlertProperties(
>     val event: String? = null,
>     val areaDesc: String? = null,
>     val severity: String? = null,
>     val status: String? = null,
>     val headline: String? = null,
> )
> ```
>
> ### Реализация выполнения инструмента
>
> Обработчик выполнения инструмента отвечает за фактическое выполнение логики каждого инструмента. Давайте добавим это:
>
> ```kotlin theme={null}
> // Register weather tools
>
> server.addTool(
>     name = "get_alerts",
>     description = "Get weather alerts for a US state. Input is a two-letter US state code (e.g. CA, NY)",
>     inputSchema = ToolSchema(
>         properties = buildJsonObject {
>             putJsonObject("state") {
>                 put("type", "string")
>                 put("description", "Two-letter US state code (e.g. CA, NY)")
>             }
>         },
>         required = listOf("state"),
>     ),
> ) { request ->
>     val state = request.arguments?.get("state")?.jsonPrimitive?.content
>         ?: return@addTool CallToolResult(
>             content = listOf(TextContent("The 'state' parameter is required.")),
>             isError = true,
>         )
>
>     val alerts = httpClient.getAlerts(state)
>     CallToolResult(content = alerts.map { TextContent(it) })
> }
>
> server.addTool(
>     name = "get_forecast",
>     description = "Get weather forecast for a location. Note: only US locations are supported by the NWS API.",
>     inputSchema = ToolSchema(
>         properties = buildJsonObject {
>             putJsonObject("latitude") {
>                 put("type", "number")
>                 put("description", "Latitude of the location")
>             }
>             putJsonObject("longitude") {
>                 put("type", "number")
>                 put("description", "Longitude of the location")
>             }
>         },
>         required = listOf("latitude", "longitude"),
>     ),
> ) { request ->
>     val latitude = request.arguments?.get("latitude")?.jsonPrimitive?.doubleOrNull
>     val longitude = request.arguments?.get("longitude")?.jsonPrimitive?.doubleOrNull
>     if (latitude == null || longitude == null) {
>         return@addTool CallToolResult(
>             content = listOf(TextContent("The 'latitude' and 'longitude' parameters are required.")),
>             isError = true,
>         )
>     }
>
>     val forecast = httpClient.getForecast(latitude, longitude)
>     CallToolResult(content = forecast.map { TextContent(it) })
> }
> ```
>
> ### Запуск сервера
>
> Наконец, реализуйте основную функцию для запуска сервера:
>
> ```kotlin theme={null}
> fun main() = runMcpServer()
> ```
>
> Вы можете запустить сервер непосредственно во время разработки:
>
> ```bash theme={null}
> ./gradlew run
> ```
>
> Для производственного использования создайте теневой JAR:
>
> ```bash theme={null}
> ./gradlew build
> java -jar build/libs/weather-all.jar
> ```
>
> Давайте теперь проверим ваш сервер на существующем хосте MCP, Claude Desktop.
>
> ## Тестирование вашего сервера с помощью Claude Desktop
>
> Прежде всего убедитесь, что у вас установлен Claude Desktop. [Вы можете установить последнюю версию здесь.](https://claude.ai/download) Если у вас уже есть Claude для рабочего стола, **убедитесь, что она обновлена до последней версии.**
>
> Нам нужно настроить Claude для рабочего стола для любого сервера MCP, который вы хотите использовать.
> Для этого откройте конфигурацию приложения Claude Desktop по адресу `~/Library/Application Support/Claude/claude_desktop_config.json` в текстовом редакторе.
> Обязательно создайте файл, если он не существует.
>
> Например, если у вас установлен [VS Code](https://code.visualstudio.com/):
>
> ```bash Linux theme={null}
> code ~/.config/Claude/claude_desktop_config.json
> ```
>
> ```bash macOS theme={null}
> code ~/Library/Application\ Support/Claude/claude_desktop_config.json
> ```
>
> ```powershell Windows theme={null}
> code $env:AppData\Claude\claude_desktop_config.json
> ```
>
> Затем вы добавите свои серверы в ключ `mcpServers`.
> Элементы пользовательского интерфейса MCP будут отображаться в Claude Desktop только в том случае, если хотя бы один сервер настроен правильно.
>
> В этом случае мы добавим наш единственный сервер погоды следующим образом:
>
> ```json macOS/Linux theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "java",
>       "args": [
>         "-jar",
>         "/ABSOLUTE/PATH/TO/PARENT/FOLDER/weather/build/libs/weather-all.jar"
>       ]
>     }
>   }
> }
> ```
>
> ```json Windows theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "java",
>       "args": [
>         "-jar",
>         "C:\\PATH\\TO\\PARENT\\FOLDER\\weather\\build\\libs\\weather-all.jar"
>       ]
>     }
>   }
> }
> ```
>
> Это сообщает Claude для рабочего стола:
>
> 1. Есть сервер MCP с именем «погода».
> 2. Запустите его, запустив `java -jar /ABSOLUTE/PATH/TO/PARENT/FOLDER/weather/build/libs/weather-all.jar`.
>
> Сохраните файл и перезапустите **Claude для Desktop**.

> [tab] C#
>
> Давайте начнем с создания нашего сервера погоды! [Вы можете найти полный код того, что мы будем создавать, здесь.](https://github.com/modelcontextprotocol/csharp-sdk/tree/main/samples/QuickstartWeatherServer)
>
> ### Что нужно знать
>
> В этом кратком руководстве предполагается, что вы знакомы с:
>
> * С#
> * LLM, такие как Claude
> * .NET 10 или выше
>
> ### Логирование на серверах MCP
>
> При реализации серверов MCP будьте осторожны с ведением журналов:
>
> **Для серверов с транспортом stdio:** Никогда не используйте `Console.WriteLine()` или `Console.Write()`, поскольку они записывают данные в стандартный вывод (stdout). Запись в стандартный вывод приведет к повреждению сообщений JSON-RPC и поломке вашего сервера.
>
> **Для серверов на базе HTTP:** Логи можно писать в стандартный вывод, поскольку он не используется для передачи HTTP-ответов.
>
> ### Лучшие практики
>
> * Используйте библиотеку журналирования, которая записывает в stderr или файлы.
>
> ### Системные требования
>
> * Установлен [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) или более поздняя версия.
>
> ### Настройка среды
>
> Сначала давайте установим `dotnet`, если вы еще этого не сделали. Вы можете скачать `dotnet` с [официального сайта Microsoft .NET](https://dotnet.microsoft.com/download/). Проверьте установку `dotnet`:
>
> ```bash theme={null}
> dotnet --version
> ```
>
> Теперь давайте создадим и настроим ваш проект:
>
> ```bash macOS/Linux theme={null}
> # Create a new directory for our project
> mkdir weather
> cd weather
> # Initialize a new C# project
> dotnet new console
> ```
>
> ```powershell Windows theme={null}
> # Create a new directory for our project
> mkdir weather
> cd weather
> # Initialize a new C# project
> dotnet new console
> ```
>
> После запуска `dotnet new console` вам будет представлен новый проект C#.
> Вы можете открыть проект в предпочитаемой IDE, например [Visual Studio](https://visualstudio.microsoft.com/) или [Rider](https://www.jetbrains.com/rider/).
> Альтернативно вы можете создать приложение C# с помощью [мастера проектов Visual Studio](https://learn.microsoft.com/en-us/visualstudio/get-started/csharp/tutorial-console?view=vs-2022).
> После создания проекта добавьте пакет NuGet для SDK протокола контекста модели и хостинг:
>
> ```bash theme={null}
> # Add the Model Context Protocol SDK NuGet package
> dotnet add package ModelContextProtocol
> # Add the .NET Hosting NuGet package
> dotnet add package Microsoft.Extensions.Hosting
> ```
>
> Теперь давайте углубимся в создание вашего сервера.
>
> ## Создание вашего сервера
>
> Откройте файл `Program.cs` в своем проекте и замените его содержимое следующим кодом:
>
> ```csharp theme={null}
> using Microsoft.Extensions.DependencyInjection;
> using Microsoft.Extensions.Hosting;
> using ModelContextProtocol;
> using System.Net.Http.Headers;
>
> var builder = Host.CreateEmptyApplicationBuilder(settings: null);
>
> builder.Services.AddMcpServer()
>     .WithStdioServerTransport()
>     .WithToolsFromAssembly();
>
> builder.Services.AddSingleton(_ =>
> {
>     var client = new HttpClient() { BaseAddress = new Uri("https://api.weather.gov") };
>     client.DefaultRequestHeaders.UserAgent.Add(new ProductInfoHeaderValue("weather-tool", "1.0"));
>     return client;
> });
>
> var app = builder.Build();
>
> await app.RunAsync();
> ```
>
> > [!NOTE]
> >
> > При создании `ApplicationHostBuilder` убедитесь, что вы используете `CreateEmptyApplicationBuilder` вместо `CreateDefaultBuilder`. Это гарантирует, что сервер не записывает в консоль никаких дополнительных сообщений. Это необходимо только для серверов, использующих транспорт STDIO.
>
> Этот код устанавливает базовое консольное приложение, которое использует SDK протокола контекста модели для создания сервера MCP со стандартным транспортом ввода-вывода.
>
> ### Вспомогательные функции Weather API
>
> Создайте класс расширения для `HttpClient`, который поможет упростить обработку запросов JSON:
>
> ```csharp theme={null}
> using System.Text.Json;
>
> internal static class HttpClientExt
> {
>     public static async Task<JsonDocument> ReadJsonDocumentAsync(this HttpClient client, string requestUri)
>     {
>         using var response = await client.GetAsync(requestUri);
>         response.EnsureSuccessStatusCode();
>         return await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync());
>     }
> }
> ```
>
> Затем определите класс с обработчиками выполнения инструментов для запроса и преобразования ответов из API Национальной метеорологической службы:
>
> ```csharp theme={null}
> using ModelContextProtocol.Server;
> using System.ComponentModel;
> using System.Globalization;
> using System.Text.Json;
>
> namespace QuickstartWeatherServer.Tools;
>
> [McpServerToolType]
> public static class WeatherTools
> {
>     [McpServerTool, Description("Get weather alerts for a US state code.")]
>     public static async Task<string> GetAlerts(
>         HttpClient client,
>         [Description("The US state code to get alerts for.")] string state)
>     {
>         using var jsonDocument = await client.ReadJsonDocumentAsync($"/alerts/active/area/{state.ToUpperInvariant()}");
>         var jsonElement = jsonDocument.RootElement;
>         var alerts = jsonElement.GetProperty("features").EnumerateArray();
>
>         if (!alerts.Any())
>         {
>             return "No active alerts for this state.";
>         }
>
>         return string.Join("\n--\n", alerts.Select(alert =>
>         {
>             JsonElement properties = alert.GetProperty("properties");
>             return $"""
>                     Event: {properties.GetProperty("event").GetString()}
>                     Area: {properties.GetProperty("areaDesc").GetString()}
>                     Severity: {properties.GetProperty("severity").GetString()}
>                     Description: {properties.GetProperty("description").GetString()}
>                     Instruction: {properties.GetProperty("instruction").GetString()}
>                     """;
>         }));
>     }
>
>     [McpServerTool, Description("Get weather forecast for a location.")]
>     public static async Task<string> GetForecast(
>         HttpClient client,
>         [Description("Latitude of the location.")] double latitude,
>         [Description("Longitude of the location.")] double longitude)
>     {
>         var pointUrl = string.Create(CultureInfo.InvariantCulture, $"/points/{latitude},{longitude}");
>         using var jsonDocument = await client.ReadJsonDocumentAsync(pointUrl);
>         var forecastUrl = jsonDocument.RootElement.GetProperty("properties").GetProperty("forecast").GetString()
>             ?? throw new Exception($"No forecast URL provided by {client.BaseAddress}points/{latitude},{longitude}");
>
>         using var forecastDocument = await client.ReadJsonDocumentAsync(forecastUrl);
>         var periods = forecastDocument.RootElement.GetProperty("properties").GetProperty("periods").EnumerateArray();
>
>         return string.Join("\n---\n", periods.Select(period => $"""
>                 {period.GetProperty("name").GetString()}
>                 Temperature: {period.GetProperty("temperature").GetInt32()}°F
>                 Wind: {period.GetProperty("windSpeed").GetString()} {period.GetProperty("windDirection").GetString()}
>                 Forecast: {period.GetProperty("detailedForecast").GetString()}
>                 """));
>     }
> }
> ```
>
> ### Запуск сервера
>
> Наконец, запустите сервер с помощью следующей команды:
>
> ```bash theme={null}
> dotnet run
> ```
>
> Это запустит сервер и будет прослушивать входящие запросы на стандартный ввод/вывод.
>
> ## Тестирование вашего сервера с помощью Claude Desktop
>
> Прежде всего убедитесь, что у вас установлен Claude Desktop. [Вы можете установить последнюю версию здесь.](https://claude.ai/download) Если у вас уже есть Claude для рабочего стола, **убедитесь, что он обновлен до последней версии.** Нам нужно будет настроить Claude для рабочего стола для любого сервера MCP, который вы хотите использовать. Для этого откройте конфигурацию приложения Claude Desktop по адресу `~/Library/Application Support/Claude/claude_desktop_config.json` в текстовом редакторе. Обязательно создайте файл, если он не существует.
> Например, если у вас установлен [VS Code](https://code.visualstudio.com/):
>
> ```bash Linux theme={null}
> code ~/.config/Claude/claude_desktop_config.json
> ```
>
> ```bash macOS theme={null}
> code ~/Library/Application\ Support/Claude/claude_desktop_config.json
> ```
>
> ```powershell Windows theme={null}
> code $env:AppData\Claude\claude_desktop_config.json
> ```
>
> Затем вы добавите свои серверы в ключ `mcpServers`. Элементы пользовательского интерфейса MCP будут отображаться в Claude Desktop только в том случае, если хотя бы один сервер настроен правильно.
> В этом случае мы добавим наш единственный сервер погоды следующим образом:
>
> ```json macOS/Linux theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "dotnet",
>       "args": ["run", "--project", "/ABSOLUTE/PATH/TO/PROJECT", "--no-build"]
>     }
>   }
> }
> ```
>
> ```json Windows theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "dotnet",
>       "args": [
>         "run",
>         "--project",
>         "C:\\ABSOLUTE\\PATH\\TO\\PROJECT",
>         "--no-build"
>       ]
>     }
>   }
> }
> ```
>
> Это сообщает Claude для рабочего стола:
>
> 1. Есть сервер MCP с именем «погода».
> 2. Чтобы запустить его, запустив `dotnet run --project /ABSOLUTE/PATH/TO/PROJECT --no-build`
>
> Сохраните файл и перезапустите **Claude для Desktop**.

> [tab] Ruby
>
> Давайте начнем с создания нашего сервера погоды! [Вы можете найти полный код того, что мы будем создавать, здесь.](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/weather-server-ruby)
>
> ### Что нужно знать
>
> В этом кратком руководстве предполагается, что вы знакомы с:
>
> * Ruby
> * LLM, такие как Claude
>
> ### Логирование на серверах MCP
>
> При реализации серверов MCP будьте осторожны с ведением журналов:
>
> **Для серверов с транспортом stdio:** Никогда не используйте `puts` или `print`, поскольку они по умолчанию записывают данные в стандартный вывод (stdout). Запись в стандартный вывод приведет к повреждению сообщений JSON-RPC и поломке вашего сервера.
>
> **Для серверов на основе HTTP: ** Логи можно писать в стандартный вывод, поскольку он не используется для передачи HTTP-ответов.
>
> ### Лучшие практики
>
> * Используйте библиотеку журналирования, которая записывает данные в stderr или файлы.
>
> ### Короткие примеры
>
> ```ruby theme={null}
> # ❌ Bad (STDIO)
> puts "Processing request"
>
> # ✅ Good (STDIO)
> require "logger"
> logger = Logger.new($stderr)
> logger.info("Processing request")
> ```
>
> ### Системные требования
>
> * Установлен Ruby 2.7 или выше.
>
> ### Настройка среды
>
> Для начала давайте убедимся, что у вас установлен Ruby. Вы можете проверить, запустив:
>
> ```bash theme={null}
> ruby --version
> ```
>
> Теперь давайте создадим и настроим наш проект:
>
> ```bash macOS/Linux theme={null}
> # Create a new directory for our project
> mkdir weather
> cd weather
>
> # Create a Gemfile
> bundle init
>
> # Add the MCP SDK dependency
> bundle add mcp
>
> # Create our server file
> touch weather.rb
> ```
>
> ```powershell Windows theme={null}
> # Create a new directory for our project
> mkdir weather
> cd weather
>
> # Create a Gemfile
> bundle init
>
> # Add the MCP SDK dependency
> bundle add mcp
>
> # Create our server file
> new-item weather.rb
> ```
>
> Теперь давайте углубимся в создание вашего сервера.
>
> ## Создание вашего сервера
>
> ### Импорт пакетов и настройка констант
>
> Откройте `weather.rb` и добавьте эти требования и константы вверху:
>
> ```ruby theme={null}
> require "json"
> require "mcp"
> require "net/http"
> require "uri"
>
> NWS_API_BASE = "https://api.weather.gov"
> USER_AGENT = "weather-app/1.0"
> ```
>
> Гем `mcp` предоставляет SDK протокола контекста модели для Ruby с классами для реализации сервера и транспорта stdio.
>
> ### Вспомогательные методы
>
> Далее давайте добавим вспомогательные методы для запроса и форматирования данных из API Национальной метеорологической службы:
>
> ```ruby theme={null}
> module HelperMethods
>   def make_nws_request(url)
>     uri = URI(url)
>     request = Net::HTTP::Get.new(uri)
>     request["User-Agent"] = USER_AGENT
>     request["Accept"] = "application/geo+json"
>
>     response = Net::HTTP.start(uri.hostname, uri.port, use_ssl: true) do |http|
>       http.request(request)
>     end
>
>     raise "HTTP #{response.code}: #{response.message}" unless response.is_a?(Net::HTTPSuccess)
>
>     JSON.parse(response.body)
>   end
>
>   def format_alert(feature)
>     properties = feature["properties"]
>
>     <<~ALERT
>       Event: #{properties["event"] || "Unknown"}
>       Area: #{properties["areaDesc"] || "Unknown"}
>       Severity: #{properties["severity"] || "Unknown"}
>       Description: #{properties["description"] || "No description available"}
>       Instructions: #{properties["instruction"] || "No specific instructions provided"}
>     ALERT
>   end
> end
> ```
>
> ### Реализация выполнения инструмента
>
> Теперь давайте определим наши классы инструментов. Каждый инструмент является подклассом `MCP::Tool` и реализует логику инструмента:
>
> ```ruby theme={null}
> class GetAlerts < MCP::Tool
>   extend HelperMethods
>
>   tool_name "get_alerts"
>   description "Get weather alerts for a US state"
>   input_schema(
>     properties: {
>       state: {
>         type: "string",
>         description: "Two-letter US state code (e.g. CA, NY)"
>       }
>     },
>     required: ["state"]
>   )
>
>   def self.call(state:)
>     url = "#{NWS_API_BASE}/alerts/active/area/#{state.upcase}"
>     data = make_nws_request(url)
>
>     if data["features"].empty?
>       return MCP::Tool::Response.new([{
>         type: "text",
>         text: "No active alerts for this state."
>       }])
>     end
>
>     alerts = data["features"].map { |feature| format_alert(feature) }
>     MCP::Tool::Response.new([{
>       type: "text",
>       text: alerts.join("\n---\n")
>     }])
>   end
> end
>
> class GetForecast < MCP::Tool
>   extend HelperMethods
>
>   tool_name "get_forecast"
>   description "Get weather forecast for a location"
>   input_schema(
>     properties: {
>       latitude: {
>         type: "number",
>         description: "Latitude of the location"
>       },
>       longitude: {
>         type: "number",
>         description: "Longitude of the location"
>       }
>     },
>     required: ["latitude", "longitude"]
>   )
>
>   def self.call(latitude:, longitude:)
>     # First get the forecast grid endpoint.
>     points_url = "#{NWS_API_BASE}/points/#{latitude},#{longitude}"
>     points_data = make_nws_request(points_url)
>
>     # Get the forecast URL from the points response.
>     forecast_url = points_data["properties"]["forecast"]
>     forecast_data = make_nws_request(forecast_url)
>
>     # Format the periods into a readable forecast.
>     periods = forecast_data["properties"]["periods"]
>     forecasts = periods.first(5).map do |period|
>       <<~FORECAST
>         #{period["name"]}:
>         Temperature: #{period["temperature"]}°#{period["temperatureUnit"]}
>         Wind: #{period["windSpeed"]} #{period["windDirection"]}
>         Forecast: #{period["detailedForecast"]}
>       FORECAST
>     end
>
>     MCP::Tool::Response.new([{
>       type: "text",
>       text: forecasts.join("\n---\n")
>     }])
>   end
> end
> ```
>
> ### Запуск сервера
>
> Наконец, инициализируйте и запустите сервер:
>
> ```ruby theme={null}
> server = MCP::Server.new(
>   name: "weather",
>   version: "1.0.0",
>   tools: [GetAlerts, GetForecast]
> )
>
> transport = MCP::Server::Transports::StdioTransport.new(server)
> transport.open
> ```
>
> Ваш сервер готов! Запустите `bundle exec ruby weather.rb`, чтобы запустить сервер MCP, который будет прослушивать сообщения от хостов MCP.
>
> Давайте теперь проверим ваш сервер на существующем хосте MCP, Claude Desktop.
>
> ## Тестирование вашего сервера с помощью Claude Desktop
>
> Прежде всего убедитесь, что у вас установлен Claude Desktop. [Вы можете установить последнюю версию здесь.](https://claude.ai/download) Если у вас уже есть Claude для рабочего стола, **убедитесь, что она обновлена до последней версии.**
>
> Нам нужно настроить Claude для рабочего стола для любого сервера MCP, который вы хотите использовать. Для этого откройте конфигурацию приложения Claude для настольного компьютера по адресу `~/Library/Application Support/Claude/claude_desktop_config.json` в текстовом редакторе. Обязательно создайте файл, если он не существует.
>
> Например, если у вас установлен [VS Code](https://code.visualstudio.com/):
>
> ```bash Linux theme={null}
> code ~/.config/Claude/claude_desktop_config.json
> ```
>
> ```bash macOS theme={null}
> code ~/Library/Application\ Support/Claude/claude_desktop_config.json
> ```
>
> ```powershell Windows theme={null}
> code $env:AppData\Claude\claude_desktop_config.json
> ```
>
> Затем вы добавите свои серверы в ключ `mcpServers`. Элементы пользовательского интерфейса MCP будут отображаться в Claude Desktop только в том случае, если хотя бы один сервер настроен правильно.
>
> В этом случае мы добавим наш единственный сервер погоды следующим образом:
>
> ```json macOS/Linux theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "bundle",
>       "args": ["exec", "ruby", "weather.rb"],
>       "cwd": "/ABSOLUTE/PATH/TO/PARENT/FOLDER/weather"
>     }
>   }
> }
> ```
>
> ```json Windows theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "bundle",
>       "args": ["exec", "ruby", "weather.rb"],
>       "cwd": "C:\\ABSOLUTE\\PATH\\TO\\PARENT\\FOLDER\\weather"
>     }
>   }
> }
> ```
>
> > [!NOTE]
> >
> > Обязательно укажите абсолютный путь к каталогу вашего проекта в поле `cwd`. Вы можете получить это, запустив `pwd` в macOS/Linux или `cd` в командной строке Windows из каталога вашего проекта. В Windows не забудьте использовать двойную обратную косую черту (`\\`) или прямую косую черту (`/`) в пути JSON.
>
> Это сообщает Claude для рабочего стола:
>
> 1. Есть сервер MCP с именем «погода».
> 2. Запустите его, запустив `bundle exec ruby weather.rb` в указанном каталоге.
>
> Сохраните файл и перезапустите **Claude для Desktop**.

> [tab] Rust
>
> Давайте начнем с создания нашего сервера погоды! [Вы можете найти полный код того, что мы будем создавать, здесь.](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/weather-server-rust)
>
> ### Что нужно знать
>
> В этом кратком руководстве предполагается, что вы знакомы с:
>
> * Язык программирования Rust
> * Асинхронность/ожидание в Rust
> * LLM, такие как Claude
>
> ### Логирование на серверах MCP
>
> При реализации серверов MCP будьте осторожны с ведением журналов:
>
> **Для серверов с транспортом stdio:** Никогда не используйте `println!()` или `print!()`, поскольку они записывают данные в стандартный вывод (stdout). Запись в стандартный вывод приведет к повреждению сообщений JSON-RPC и поломке вашего сервера.
>
> **Для серверов на базе HTTP:** Логи можно писать в стандартный вывод, поскольку он не используется для передачи HTTP-ответов.
>
> ### Лучшие практики
>
> * Используйте библиотеку журналирования, которая записывает в stderr или файлы, например `tracing` или `log` в Rust.
> * Настройте структуру ведения журнала, чтобы избежать вывода на стандартный вывод.
>
> ### Короткие примеры
>
> ```rust theme={null}
> // ❌ Bad (STDIO)
> println!("Processing request");
>
> // ✅ Good (STDIO)
> eprintln!("Processing request"); // writes to stderr
> ```
>
> ### Системные требования
>
> * Установлен Rust 1.88 или выше. Это минимальная версия, заявленная в контейнере `rmcp`.
> * Cargo (поставляется с установкой Rust).
>
> ### Настройка среды
>
> Сначала давайте установим Rust, если вы еще этого не сделали. Вы можете установить Rust с [rust-lang.org](https://www.rust-lang.org/tools/install):
>
> ```bash macOS/Linux theme={null}
> curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
> ```
>
> ```powershell Windows theme={null}
> # Download and run rustup-init.exe from https://rustup.rs/
> ```
>
> Проверьте установку Rust:
>
> ```bash theme={null}
> rustc --version
> cargo --version
> ```
>
> Теперь давайте создадим и настроим наш проект:
>
> ```bash macOS/Linux theme={null}
> # Create a new Rust project
> cargo new weather
> cd weather
> ```
>
> ```powershell Windows theme={null}
> # Create a new Rust project
> cargo new weather
> cd weather
> ```
>
> Обновите `Cargo.toml`, чтобы добавить необходимые зависимости:
>
> ```toml Cargo.toml theme={null}
> [package]
> name = "weather"
> version = "0.1.0"
> edition = "2024"
>
> [dependencies]
> rmcp = { version = "3.4", features = ["server", "macros", "transport-io"] }
> tokio = { version = "1.53", features = ["full"] }
> reqwest = { version = "0.13", features = ["json"] }
> serde = { version = "1.0", features = ["derive"] }
> serde_json = "1.0"
> anyhow = "1.0"
> ```
>
> Теперь давайте углубимся в создание вашего сервера.
>
> ## Создание вашего сервера
>
> ### Импорт пакетов и констант
>
> Откройте `src/main.rs` и добавьте эти импорты и константы вверху:
>
> ```rust theme={null}
> use anyhow::Result;
> use rmcp::{
>     ErrorData, ServerHandler, ServiceExt,
>     handler::server::{router::tool::ToolRouter, tool::schema_for_output, wrapper::Parameters},
>     model::*,
>     schemars::{self, JsonSchema},
>     tool, tool_handler, tool_router,
>     transport::stdio,
> };
> use serde::Deserialize;
> use serde::de::DeserializeOwned;
> use serde::Serialize;
>
> const NWS_API_BASE: &str = "https://api.weather.gov";
> const USER_AGENT: &str = "weather-app/1.0";
> ```
>
> Крейт `rmcp` предоставляет SDK Model Context Protocol для Rust с функциями для реализации сервера, процедурными макросами и транспортом stdio. `Parameters` разворачивает аргументы, которые клиент отправляет инструменту, `schema_for_output` создает схему JSON, которую инструмент рекламирует для своих результатов, а `stdio` — это стандартный транспорт ввода и вывода.
>
> ### Структуры данных
>
> Далее давайте определим структуры данных для десериализации ответов от API Национальной метеорологической службы:
>
> ```rust theme={null}
> #[derive(Debug, Deserialize)]
> struct AlertsResponse {
>     features: Vec<AlertFeature>,
> }
>
> #[derive(Debug, Deserialize)]
> struct AlertFeature {
>     properties: AlertProperties,
> }
>
> #[derive(Debug, Deserialize)]
> struct AlertProperties {
>     event: Option<String>,
>     #[serde(rename = "areaDesc")]
>     area_desc: Option<String>,
>     severity: Option<String>,
>     description: Option<String>,
>     instruction: Option<String>,
> }
>
> #[derive(Debug, Deserialize)]
> struct PointsResponse {
>     properties: PointsProperties,
> }
>
> #[derive(Debug, Deserialize)]
> struct PointsProperties {
>     forecast: String,
> }
>
> #[derive(Debug, Deserialize)]
> struct ForecastResponse {
>     properties: ForecastProperties,
> }
>
> #[derive(Debug, Deserialize)]
> struct ForecastProperties {
>     periods: Vec<ForecastPeriod>,
> }
>
> #[derive(Debug, Deserialize)]
> struct ForecastPeriod {
>     name: String,
>     temperature: i32,
>     #[serde(rename = "temperatureUnit")]
>     temperature_unit: String,
>     #[serde(rename = "windSpeed")]
>     wind_speed: String,
>     #[serde(rename = "windDirection")]
>     wind_direction: String,
>     #[serde(rename = "detailedForecast")]
>     detailed_forecast: String,
> }
> ```
>
> Каждый инструмент также возвращает структурированное содержимое рядом с текстом. Определите типы, которые его описывают. Получение `JsonSchema` позволяет серверу объявлять их форму в качестве выходной схемы инструмента, а комментарии документа становятся описаниями свойств в этой схеме:
>
> ```rust theme={null}
> /// One element of `get_alerts`' structured content. Declaring `Vec<Alert>` as
> /// the output schema makes `structuredContent` a top-level JSON array rather
> /// than an object wrapping one, which revision 2026-07-28 is the first to allow.
> #[derive(Debug, Serialize, JsonSchema)]
> pub struct Alert {
>     /// The kind of weather event.
>     event: String,
>     /// The area the alert covers.
>     area: String,
>     /// How severe the event is.
>     severity: String,
>     /// What is happening.
>     description: String,
>     /// What people in the area should do.
>     instructions: String,
> }
>
> /// `get_forecast`' structured content: the object case.
> #[derive(Debug, Serialize, JsonSchema)]
> pub struct Forecast {
>     /// Latitude the forecast is for.
>     latitude: f32,
>     /// Longitude the forecast is for.
>     longitude: f32,
>     /// The forecast periods, soonest first.
>     periods: Vec<Period>,
> }
>
> #[derive(Debug, Serialize, JsonSchema)]
> pub struct Period {
>     name: String,
>     temperature: i32,
>     temperature_unit: String,
>     wind_speed: String,
>     wind_direction: String,
>     detailed_forecast: String,
> }
> ```
>
> ### Вспомогательные функции
>
> Добавьте вспомогательные функции для выполнения запросов API, форматирования текста и создания результатов инструмента, которые содержат как текст, так и структурированный контент:
>
> ```rust theme={null}
> async fn make_nws_request<T: DeserializeOwned>(url: &str) -> Result<T> {
>     let client = reqwest::Client::new();
>     let rsp = client
>         .get(url)
>         .header(reqwest::header::USER_AGENT, USER_AGENT)
>         .header(reqwest::header::ACCEPT, "application/geo+json")
>         .send()
>         .await?
>         .error_for_status()?;
>     Ok(rsp.json::<T>().await?)
> }
>
> fn format_alert(alert: &Alert) -> String {
>     format!(
>         "Event: {}\nArea: {}\nSeverity: {}\nDescription: {}\nInstructions: {}",
>         alert.event, alert.area, alert.severity, alert.description, alert.instructions
>     )
> }
>
> fn format_period(period: &Period) -> String {
>     format!(
>         "{}:\nTemperature: {}°{}\nWind: {} {}\nForecast: {}",
>         period.name,
>         period.temperature,
>         period.temperature_unit,
>         period.wind_speed,
>         period.wind_direction,
>         period.detailed_forecast
>     )
> }
>
> /// Build a result carrying both channels.
> fn dual_channel_result(
>     text: String,
>     structured: impl Serialize,
> ) -> Result<CallToolResult, ErrorData> {
>     let value = serde_json::to_value(structured).map_err(|e| {
>         ErrorData::internal_error(format!("failed to serialize structured content: {e}"), None)
>     })?;
>     let mut result = CallToolResult::success(vec![ContentBlock::text(text)]);
>     result.structured_content = Some(value);
>     Ok(result)
> }
> ```
>
> `dual_channel_result` создает `CallToolResult`, `content` которого содержит удобочитаемый текст, а `structured_content` — JSON, соответствующий схеме вывода инструмента.
>
> ### Реализация сервера погоды и инструментов
>
> Теперь определите типы запросов, которые будут отправлять клиенты MCP:
>
> ```rust theme={null}
> #[derive(serde::Deserialize, JsonSchema)]
> pub struct MCPForecastRequest {
>     /// Latitude of the location.
>     latitude: f32,
>     /// Longitude of the location.
>     longitude: f32,
> }
>
> #[derive(serde::Deserialize, JsonSchema)]
> pub struct MCPAlertRequest {
>     /// Two-letter US state code (e.g. CA, NY).
>     state: String,
> }
> ```
>
> Теперь давайте реализуем основную структуру сервера Weather с обработчиками инструментов:
>
> ```rust theme={null}
> #[derive(Clone)]
> pub struct Weather {
>     tool_router: ToolRouter<Weather>,
> }
>
> #[tool_router(router = tool_router)]
> impl Weather {
>     fn new() -> Self {
>         Self {
>             tool_router: Self::tool_router(),
>         }
>     }
>
>     #[tool(
>         description = "Get weather alerts for a US state.",
>         output_schema = schema_for_output::<Vec<Alert>>()
>     )]
>     async fn get_alerts(
>         &self,
>         Parameters(MCPAlertRequest { state }): Parameters<MCPAlertRequest>,
>     ) -> Result<CallToolResult, ErrorData> {
>         let state = state.to_uppercase();
>         let url = format!("{NWS_API_BASE}/alerts/active/area/{state}");
>
>         let Ok(data) = make_nws_request::<AlertsResponse>(&url).await else {
>             return Ok(CallToolResult::error(vec![ContentBlock::text(format!(
>                 "Unable to fetch alerts for {state}."
>             ))]));
>         };
>
>         // An empty result is an empty array, not an error.
>         let alerts: Vec<Alert> = data
>             .features
>             .into_iter()
>             .map(|feature| {
>                 let props = feature.properties;
>                 Alert {
>                     event: props.event.unwrap_or_else(|| "Unknown".into()),
>                     area: props.area_desc.unwrap_or_else(|| "Unknown".into()),
>                     severity: props.severity.unwrap_or_else(|| "Unknown".into()),
>                     description: props
>                         .description
>                         .unwrap_or_else(|| "No description available".into()),
>                     instructions: props
>                         .instruction
>                         .unwrap_or_else(|| "No specific instructions provided".into()),
>                 }
>             })
>             .collect();
>
>         let text = if alerts.is_empty() {
>             "No active alerts for this state.".to_string()
>         } else {
>             alerts
>                 .iter()
>                 .map(format_alert)
>                 .collect::<Vec<_>>()
>                 .join("\n---\n")
>         };
>
>         dual_channel_result(text, &alerts)
>     }
>
>     #[tool(
>         description = "Get weather forecast for a location.",
>         output_schema = schema_for_output::<Forecast>()
>     )]
>     async fn get_forecast(
>         &self,
>         Parameters(MCPForecastRequest {
>             latitude,
>             longitude,
>         }): Parameters<MCPForecastRequest>,
>     ) -> Result<CallToolResult, ErrorData> {
>         let points_url = format!("{NWS_API_BASE}/points/{latitude},{longitude}");
>         let Ok(points_data) = make_nws_request::<PointsResponse>(&points_url).await else {
>             return Ok(CallToolResult::error(vec![ContentBlock::text(
>                 "Unable to fetch forecast data for this location.",
>             )]));
>         };
>
>         let forecast_url = points_data.properties.forecast;
>         let Ok(forecast_data) = make_nws_request::<ForecastResponse>(&forecast_url).await else {
>             return Ok(CallToolResult::error(vec![ContentBlock::text(
>                 "Unable to fetch detailed forecast.",
>             )]));
>         };
>
>         let forecast = Forecast {
>             latitude,
>             longitude,
>             periods: forecast_data
>                 .properties
>                 .periods
>                 .into_iter()
>                 .take(5) // Next 5 periods only
>                 .map(|p| Period {
>                     name: p.name,
>                     temperature: p.temperature,
>                     temperature_unit: p.temperature_unit,
>                     wind_speed: p.wind_speed,
>                     wind_direction: p.wind_direction,
>                     detailed_forecast: p.detailed_forecast,
>                 })
>                 .collect(),
>         };
>
>         let text = forecast
>             .periods
>             .iter()
>             .map(format_period)
>             .collect::<Vec<_>>()
>             .join("\n---\n");
>
>         dual_channel_result(text, &forecast)
>     }
> }
> ```
>
> Макрос `#[tool_router]` автоматически генерирует логику маршрутизации, а атрибут `#[tool]` помечает методы как инструменты MCP. Каждый инструмент объявляет `output_schema` и возвращает `Result<CallToolResult, ErrorData>`. О неудачном запросе к службе погоды сообщается с кодом `CallToolResult::error`, который клиент получает как сбой инструмента.
>
> ### Реализация ServerHandler
>
> Реализуйте признак `ServerHandler`, чтобы объявить имя, версию и возможности сервера:
>
> ```rust theme={null}
> #[tool_handler(router = self.tool_router)]
> impl ServerHandler for Weather {
>     fn get_info(&self) -> ServerConfig {
>         let mut info = ServerConfig::default();
>         // Without this the server reports rmcp's own crate name and version
>         // rather than its own.
>         info.server_info = Implementation::new("weather", "1.0.0");
>         info.capabilities = ServerCapabilities::builder().enable_tools().build();
>         info
>     }
> }
> ```
>
> `get_info` возвращает `ServerConfig`. Установка `server_info` заставляет сервер сообщать свое собственное имя и версию, а не имя и версию ящика `rmcp`.
>
> ### Запуск сервера
>
> Наконец, реализуйте основную функцию для запуска сервера с использованием транспорта stdio:
>
> ```rust theme={null}
> #[tokio::main]
> async fn main() -> Result<()> {
>     let service = Weather::new().serve(stdio()).await?;
>     service.waiting().await?;
>     Ok(())
> }
> ```
>
> Создайте свой сервер с помощью:
>
> ```bash theme={null}
> cargo build --release
> ```
>
> Скомпилированный двоичный файл будет находиться в каталоге `target/release/weather`.
>
> Давайте теперь проверим ваш сервер на существующем хосте MCP, Claude Desktop.
>
> ## Тестирование вашего сервера с помощью Claude Desktop
>
> Прежде всего убедитесь, что у вас установлен Claude Desktop. [Вы можете установить последнюю версию здесь.](https://claude.ai/download) Если у вас уже есть Claude для рабочего стола, **убедитесь, что она обновлена до последней версии.**
>
> Нам нужно настроить Claude для рабочего стола для любого сервера MCP, который вы хотите использовать. Для этого откройте конфигурацию приложения Claude для настольного компьютера по адресу `~/Library/Application Support/Claude/claude_desktop_config.json` в текстовом редакторе. Обязательно создайте файл, если он не существует.
>
> Например, если у вас установлен [VS Code](https://code.visualstudio.com/):
>
> ```bash Linux theme={null}
> code ~/.config/Claude/claude_desktop_config.json
> ```
>
> ```bash macOS theme={null}
> code ~/Library/Application\ Support/Claude/claude_desktop_config.json
> ```
>
> ```powershell Windows theme={null}
> code $env:AppData\Claude\claude_desktop_config.json
> ```
>
> Затем вы добавите свои серверы в ключ `mcpServers`. Элементы пользовательского интерфейса MCP будут отображаться в Claude Desktop только в том случае, если хотя бы один сервер настроен правильно.
>
> В этом случае мы добавим наш единственный сервер погоды следующим образом:
>
> ```json macOS/Linux theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "/ABSOLUTE/PATH/TO/PARENT/FOLDER/weather/target/release/weather"
>     }
>   }
> }
> ```
>
> ```json Windows theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "C:\\ABSOLUTE\\PATH\\TO\\PARENT\\FOLDER\\weather\\target\\release\\weather.exe"
>     }
>   }
> }
> ```
>
> > [!NOTE]
> >
> > Убедитесь, что вы указали абсолютный путь к скомпилированному двоичному файлу. Вы можете получить это, запустив `pwd` в macOS/Linux или `cd` в командной строке Windows из каталога вашего проекта. В Windows не забудьте использовать двойную обратную косую черту (`\\`) или прямую косую черту (`/`) в пути JSON и добавьте расширение `.exe`.
>
> Это сообщает Claude для рабочего стола:
>
> 1. Есть сервер MCP с именем «погода».
> 2. Запустите его, запустив скомпилированный двоичный файл по указанному пути.
>
> Сохраните файл и перезапустите **Claude для Desktop**.

> [tab] Go
>
> Давайте начнем с создания нашего сервера погоды! [Вы можете найти полный код того, что мы будем создавать, здесь.](https://github.com/modelcontextprotocol/quickstart-resources/tree/main/weather-server-go)
>
> ### Что нужно знать
>
> В этом кратком руководстве предполагается, что вы знакомы с:
>
> * Go
> * LLM, такие как Claude
>
> ### Логирование на серверах MCP
>
> При реализации серверов MCP будьте осторожны с ведением журналов:
>
> **Для серверов с транспортом stdio:** Никогда не используйте `fmt.Println()` или `fmt.Printf()`, поскольку они записывают данные в стандартный вывод (stdout). Запись в стандартный вывод приведет к повреждению сообщений JSON-RPC и поломке вашего сервера.
>
> **Для серверов на основе HTTP:** Логи можно писать в стандартный вывод, поскольку он не используется для передачи HTTP-ответов.
>
> ### Лучшие практики
>
> * Используйте `log.Println()` (по умолчанию это stderr) или библиотеку журналирования, которая записывает в stderr или файлы.
> * Используйте `fmt.Fprintf(os.Stderr, ...)` для явной записи в stderr.
>
> ### Короткие примеры
>
> ```go theme={null}
> // ❌ Bad (STDIO)
> fmt.Println("Processing request")
>
> // ✅ Good (STDIO)
> log.Println("Processing request") // defaults to stderr
>
> // ✅ Good (STDIO)
> fmt.Fprintln(os.Stderr, "Processing request")
> ```
>
> ### Системные требования
>
> * Установлен Go 1.25 или выше.
>
> ### Настройка среды
>
> Сначала давайте установим Go, если вы еще этого не сделали. Вы можете загрузить и установить Go с сайта [go.dev](https://go.dev/dl/).
>
> Проверьте установку Go:
>
> ```bash theme={null}
> go version
> ```
>
> Теперь создадим и настроим наш проект:
>
> ```bash macOS/Linux theme={null}
> # Create a new directory for our project
> mkdir weather
> cd weather
>
> # Initialize Go module
> go mod init weather
>
> # Install dependencies
> go get github.com/modelcontextprotocol/go-sdk/mcp
>
> # Create our server file
> touch main.go
> ```
>
> ```powershell Windows theme={null}
> # Create a new directory for our project
> md weather
> cd weather
>
> # Initialize Go module
> go mod init weather
>
> # Install dependencies
> go get github.com/modelcontextprotocol/go-sdk/mcp
>
> # Create our server file
> new-item main.go
> ```
>
> Теперь давайте углубимся в создание вашего сервера.
>
> ## Создание вашего сервера
>
> ### Импорт пакетов и констант
>
> Добавьте это в начало вашего `main.go`:
>
> ```go theme={null}
> package main
>
> import (
> 	"cmp"
> 	"context"
> 	"encoding/json"
> 	"fmt"
> 	"io"
> 	"log"
> 	"net/http"
> 	"strings"
>
> 	"github.com/modelcontextprotocol/go-sdk/mcp"
> )
>
> const (
> 	NWSAPIBase = "https://api.weather.gov"
> 	UserAgent  = "weather-app/1.0"
> )
> ```
>
> ### Структуры данных
>
> Далее давайте определим структуры данных, используемые нашими инструментами:
>
> ```go theme={null}
> type PointsResponse struct {
> 	Properties struct {
> 		Forecast string `json:"forecast"`
> 	} `json:"properties"`
> }
>
> type ForecastResponse struct {
> 	Properties struct {
> 		Periods []ForecastPeriod `json:"periods"`
> 	} `json:"properties"`
> }
>
> type ForecastPeriod struct {
> 	Name             string `json:"name"`
> 	Temperature      int    `json:"temperature"`
> 	TemperatureUnit  string `json:"temperatureUnit"`
> 	WindSpeed        string `json:"windSpeed"`
> 	WindDirection    string `json:"windDirection"`
> 	DetailedForecast string `json:"detailedForecast"`
> }
>
> type AlertsResponse struct {
> 	Features []AlertFeature `json:"features"`
> }
>
> type AlertFeature struct {
> 	Properties AlertProperties `json:"properties"`
> }
>
> type AlertProperties struct {
> 	Event       string `json:"event"`
> 	AreaDesc    string `json:"areaDesc"`
> 	Severity    string `json:"severity"`
> 	Description string `json:"description"`
> 	Instruction string `json:"instruction"`
> }
>
> type ForecastInput struct {
> 	Latitude  float64 `json:"latitude" jsonschema:"Latitude of the location"`
> 	Longitude float64 `json:"longitude" jsonschema:"Longitude of the location"`
> }
>
> type AlertsInput struct {
> 	State string `json:"state" jsonschema:"Two-letter US state code (e.g. CA, NY)"`
> }
> ```
>
> ### Вспомогательные функции
>
> Далее давайте добавим наши вспомогательные функции для запроса и форматирования данных из API Национальной метеорологической службы:
>
> ```go theme={null}
> func makeNWSRequest[T any](ctx context.Context, url string) (*T, error) {
> 	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
> 	if err != nil {
> 		return nil, fmt.Errorf("failed to create request: %w", err)
> 	}
>
> 	req.Header.Set("User-Agent", UserAgent)
> 	req.Header.Set("Accept", "application/geo+json")
>
> 	client := http.DefaultClient
> 	resp, err := client.Do(req)
> 	if err != nil {
> 		return nil, fmt.Errorf("failed to make request to %s: %w", url, err)
> 	}
> 	defer resp.Body.Close()
>
> 	if resp.StatusCode != http.StatusOK {
> 		body, _ := io.ReadAll(resp.Body)
> 		return nil, fmt.Errorf("HTTP error %d: %s", resp.StatusCode, string(body))
> 	}
>
> 	var result T
> 	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
> 		return nil, fmt.Errorf("failed to decode response: %w", err)
> 	}
>
> 	return &result, nil
> }
>
> func formatAlert(alert AlertFeature) string {
> 	props := alert.Properties
> 	event := cmp.Or(props.Event, "Unknown")
> 	areaDesc := cmp.Or(props.AreaDesc, "Unknown")
> 	severity := cmp.Or(props.Severity, "Unknown")
> 	description := cmp.Or(props.Description, "No description available")
> 	instruction := cmp.Or(props.Instruction, "No specific instructions provided")
>
> 	return fmt.Sprintf(`
> Event: %s
> Area: %s
> Severity: %s
> Description: %s
> Instructions: %s
> `, event, areaDesc, severity, description, instruction)
> }
>
> func formatPeriod(period ForecastPeriod) string {
> 	return fmt.Sprintf(`
> %s:
> Temperature: %d°%s
> Wind: %s %s
> Forecast: %s
> `, period.Name, period.Temperature, period.TemperatureUnit,
> 		period.WindSpeed, period.WindDirection, period.DetailedForecast)
> }
> ```
>
> ### Реализация выполнения инструмента
>
> Обработчик выполнения инструмента отвечает за фактическое выполнение логики каждого инструмента. Давайте добавим это:
>
> ```go theme={null}
> func getForecast(ctx context.Context, req *mcp.CallToolRequest, input ForecastInput) (
> 	*mcp.CallToolResult, any, error,
> ) {
> 	// Get points data
> 	pointsURL := fmt.Sprintf("%s/points/%f,%f", NWSAPIBase, input.Latitude, input.Longitude)
> 	pointsData, err := makeNWSRequest[PointsResponse](ctx, pointsURL)
> 	if err != nil {
> 		return &mcp.CallToolResult{
> 			Content: []mcp.Content{
> 				&mcp.TextContent{Text: "Unable to fetch forecast data for this location."},
> 			},
> 			IsError: true,
> 		}, nil, nil
> 	}
>
> 	// Get forecast data
> 	forecastURL := pointsData.Properties.Forecast
> 	if forecastURL == "" {
> 		return &mcp.CallToolResult{
> 			Content: []mcp.Content{
> 				&mcp.TextContent{Text: "Unable to fetch forecast URL."},
> 			},
> 			IsError: true,
> 		}, nil, nil
> 	}
>
> 	forecastData, err := makeNWSRequest[ForecastResponse](ctx, forecastURL)
> 	if err != nil {
> 		return &mcp.CallToolResult{
> 			Content: []mcp.Content{
> 				&mcp.TextContent{Text: "Unable to fetch detailed forecast."},
> 			},
> 			IsError: true,
> 		}, nil, nil
> 	}
>
> 	// Format the periods
> 	periods := forecastData.Properties.Periods
> 	if len(periods) == 0 {
> 		return &mcp.CallToolResult{
> 			Content: []mcp.Content{
> 				&mcp.TextContent{Text: "No forecast periods available."},
> 			},
> 			IsError: true,
> 		}, nil, nil
> 	}
>
> 	// Show next 5 periods
> 	var forecasts []string
> 	for i := range min(5, len(periods)) {
> 		forecasts = append(forecasts, formatPeriod(periods[i]))
> 	}
>
> 	result := strings.Join(forecasts, "\n---\n")
>
> 	return &mcp.CallToolResult{
> 		Content: []mcp.Content{
> 			&mcp.TextContent{Text: result},
> 		},
> 	}, nil, nil
> }
>
> func getAlerts(ctx context.Context, req *mcp.CallToolRequest, input AlertsInput) (
> 	*mcp.CallToolResult, any, error,
> ) {
> 	// Build alerts URL
> 	stateCode := strings.ToUpper(input.State)
> 	alertsURL := fmt.Sprintf("%s/alerts/active/area/%s", NWSAPIBase, stateCode)
>
> 	alertsData, err := makeNWSRequest[AlertsResponse](ctx, alertsURL)
> 	if err != nil {
> 		return &mcp.CallToolResult{
> 			Content: []mcp.Content{
> 				&mcp.TextContent{Text: "Unable to fetch alerts."},
> 			},
> 			IsError: true,
> 		}, nil, nil
> 	}
>
> 	// Check if there are any alerts
> 	if len(alertsData.Features) == 0 {
> 		return &mcp.CallToolResult{
> 			Content: []mcp.Content{
> 				&mcp.TextContent{Text: "No active alerts for this state."},
> 			},
> 		}, nil, nil
> 	}
>
> 	// Format alerts
> 	var alerts []string
> 	for _, feature := range alertsData.Features {
> 		alerts = append(alerts, formatAlert(feature))
> 	}
>
> 	result := strings.Join(alerts, "\n---\n")
>
> 	return &mcp.CallToolResult{
> 		Content: []mcp.Content{
> 			&mcp.TextContent{Text: result},
> 		},
> 	}, nil, nil
> }
> ```
>
> ### Запуск сервера
>
> Наконец, реализуйте основную функцию для запуска сервера:
>
> ```go theme={null}
> func main() {
> 	// Create MCP server
> 	server := mcp.NewServer(&mcp.Implementation{
> 		Name:    "weather",
> 		Version: "1.0.0",
> 	}, nil)
>
> 	// Add get_forecast tool
> 	mcp.AddTool(server, &mcp.Tool{
> 		Name:        "get_forecast",
> 		Description: "Get weather forecast for a location",
> 	}, getForecast)
>
> 	// Add get_alerts tool
> 	mcp.AddTool(server, &mcp.Tool{
> 		Name:        "get_alerts",
> 		Description: "Get weather alerts for a US state",
> 	}, getAlerts)
>
> 	// Run server on stdio transport
> 	if err := server.Run(context.Background(), &mcp.StdioTransport{}); err != nil {
> 		log.Fatal(err)
> 	}
> }
> ```
>
> Создайте свой сервер с помощью:
>
> ```bash theme={null}
> go build -o weather .
> ```
>
> Скомпилированный двоичный файл будет находиться в каталоге `./weather`.
>
> Давайте теперь проверим ваш сервер на существующем хосте MCP, Claude Desktop.
>
> ## Тестирование вашего сервера с помощью Claude Desktop
>
> Прежде всего убедитесь, что у вас установлен Claude Desktop. [Вы можете установить последнюю версию здесь.](https://claude.ai/download) Если у вас уже есть Claude для рабочего стола, **убедитесь, что она обновлена до последней версии.**
>
> Нам нужно настроить Claude для рабочего стола для любого сервера MCP, который вы хотите использовать. Для этого откройте конфигурацию приложения Claude для настольного компьютера по адресу `~/Library/Application Support/Claude/claude_desktop_config.json` в текстовом редакторе. Обязательно создайте файл, если он не существует.
>
> Например, если у вас установлен [VS Code](https://code.visualstudio.com/):
>
> ```bash Linux theme={null}
> code ~/.config/Claude/claude_desktop_config.json
> ```
>
> ```bash macOS theme={null}
> code ~/Library/Application\ Support/Claude/claude_desktop_config.json
> ```
>
> ```powershell Windows theme={null}
> code $env:AppData\Claude\claude_desktop_config.json
> ```
>
> Затем вы добавите свои серверы в ключ `mcpServers`. Элементы пользовательского интерфейса MCP будут отображаться в Claude Desktop только в том случае, если хотя бы один сервер настроен правильно.
>
> В этом случае мы добавим наш единственный сервер погоды следующим образом:
>
> ```json macOS/Linux theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "/ABSOLUTE/PATH/TO/PARENT/FOLDER/weather/weather"
>     }
>   }
> }
> ```
>
> ```json Windows theme={null}
> {
>   "mcpServers": {
>     "weather": {
>       "command": "C:\\ABSOLUTE\\PATH\\TO\\PARENT\\FOLDER\\weather\\weather.exe"
>     }
>   }
> }
> ```
>
> > [!NOTE]
> >
> > Убедитесь, что вы указали абсолютный путь к скомпилированному двоичному файлу. Вы можете получить это, запустив `pwd` в macOS/Linux или `cd` в командной строке Windows из каталога вашего проекта. В Windows не забудьте использовать двойную обратную косую черту (`\\`) или прямую косую черту (`/`) в пути JSON и добавьте расширение `.exe`.
>
> Это сообщает Claude для рабочего стола:
>
> 1. Есть сервер MCP с именем «погода».
> 2. Запустите его, запустив скомпилированный двоичный файл по указанному пути.
>
> Сохраните файл и перезапустите **Claude для Desktop**.

### Проверка с помощью запросов

Давайте удостоверимся, что Claude Desktop использует два инструмента, которые мы предоставили на нашем сервере `weather`. Это можно сделать, найдя значок «Добавить файлы, соединители и т. д. /» ![](https://mintcdn.com/mcp/cpXzQjUOzyH0mCNH/images/claude-add-files-connectors-and-more.png?fit=max\&auto=format\&n=cpXzQjUOzyH0mCNH\&q=85\&s=53acf21f6807dd5323b70b84b5d98d8a):

![](https://mintcdn.com/mcp/zNouQwo2h8cbxlDS/images/visual-indicator-mcp-tools.png?fit=max\&auto=format\&n=zNouQwo2h8cbxlDS\&q=85\&s=1bf23a2cfc5f6dd3dac1c7574cceebc9)

После нажатия на значок плюса наведите курсор на меню «Разъемы». Вы должны увидеть свой метеорологический сервер в списке:

![](https://mintcdn.com/mcp/zNouQwo2h8cbxlDS/images/available-mcp-tools.png?fit=max\&auto=format\&n=zNouQwo2h8cbxlDS\&q=85\&s=e2ace1ac88895a5fe30ebd8d01456bc3)

Если ваш сервер не подключается Claude для рабочего стола, перейдите к разделу [Устранение неполадок](#troubleshooting), где приведены советы по отладке.

Если сервер появился в меню «Коннекторы», теперь вы можете протестировать свой сервер, выполнив следующие команды в Claude Desktop:

* Какая погода в Сакраменто?
* Каковы активные предупреждения о погоде в Техасе?

![](https://mintcdn.com/mcp/4ZXF1PrDkEaJvXpn/images/current-weather.png?fit=max\&auto=format\&n=4ZXF1PrDkEaJvXpn\&q=85\&s=dce7b2f8a06c20ba358e4bd2e75fa4c7)

![](https://mintcdn.com/mcp/4ZXF1PrDkEaJvXpn/images/weather-alerts.png?fit=max\&auto=format\&n=4ZXF1PrDkEaJvXpn\&q=85\&s=c4762bf2bd84a8781846d2965af3e4a4)

> [!NOTE]
>
> Поскольку это Национальная метеорологическая служба США, запросы будут работать только для местоположений в США.

## Как это работает

Когда вы задаете вопрос:

1. Клиент отправляет ваш вопрос Claude.
2. Claude анализирует доступные инструменты и решает, какой из них использовать.
3. Клиент выполняет выбранные инструменты через сервер MCP.
4. Результаты отправляются обратно Claude.
5. Claude формулирует ответ на естественном языке
6. Вам отображается ответ!

## Устранение неполадок

> [accordion] Проблемы подключения к Claude Desktop
>
> **Получение журналов от Claude для Desktop**
>
> Журналирование Claude.app, связанное с MCP, записывается в файлы журналов в `~/Library/Logs/Claude` (macOS) или `~/.config/Claude/logs/` (Linux):
>
> * `mcp.log` будет содержать общую регистрацию подключений MCP и сбоев подключения.
> * Файлы с именем `mcp-server-SERVERNAME.log` будут содержать выходные данные stderr с именованного сервера. Серверы Stdio могут использовать stderr для всех своих журналов, поэтому эти файлы не ограничиваются ошибками.
>
> Вы можете запустить следующую команду, чтобы просмотреть последние журналы и просмотреть все новые:
>
> ```bash macOS theme={null}
> # Check Claude's logs for errors
> tail -n 20 -f ~/Library/Logs/Claude/mcp*.log
> ```
>
> ```bash Linux theme={null}
> # Check Claude's logs for errors
> tail -n 20 -f ~/.config/Claude/logs/mcp*.log
> ```
>
> **Сервер не отображается в Claude**
>
> 1. Проверьте синтаксис файла `claude_desktop_config.json`.
>
> 2. Убедитесь, что путь к вашему проекту абсолютный, а не относительный.
>
> 3. Полностью перезапустите Claude для рабочего стола.
>
> > [!WARNING]
> >
> > Чтобы правильно перезапустить Claude Desktop, необходимо полностью выйти из приложения:
> >
> > * **Windows**: щелкните правой кнопкой мыши значок Claude на панели задач (который может быть скрыт в меню «скрытые значки») и выберите «Выход» или «Выход».
> > * **macOS**: используйте Cmd+Q или выберите «Выйти из Claude» в строке меню.
> > * **Linux**: щелкните правой кнопкой мыши значок Claude на панели задач и выберите «Выход» или запустите `pkill -f claude-desktop` из терминала.
> >
> > Простое закрытие окна не приведет к полному выходу из приложения, и изменения конфигурации вашего сервера MCP не вступят в силу.
>
> **Tool вызывает сбой молча**
>
> Если Claude пытается использовать инструменты, но у них ничего не получается:
>
> 1. Проверьте журналы Claude на наличие ошибок.
> 2. Убедитесь, что ваш сервер собирается и работает без ошибок.
> 3. Попробуйте перезапустить Claude для рабочего стола.
>
> **Ничего из этого не работает. Что мне делать?**
>
> Обратитесь к нашему [руководству по отладке](https://modelcontextprotocol.io/docs/2026-07-28/tools/debugging.md) для получения более эффективных инструментов отладки и более подробных инструкций.

> [accordion] Проблемы с API погоды
>
> **Ошибка: не удалось получить данные точек сетки**
>
> Обычно это означает:
>
> 1. Координаты находятся за пределами США.
> 2. У API NWS возникли проблемы.
> 3. Ваша ставка ограничена
>
> Исправление:
>
> * Убедитесь, что вы используете координаты США.
> * Добавьте небольшую задержку между запросами.
> * Проверьте страницу состояния API NWS.
>
> **Ошибка: нет активных оповещений для \[STATE]**
>
> Это не ошибка — это просто означает, что для этого штата нет текущих предупреждений о погоде. Попробуйте другое состояние или проверьте в суровую погоду.

> [!NOTE]
>
> Для получения более подробной информации по устранению неполадок ознакомьтесь с нашим руководством по [Отладке MCP](https://modelcontextprotocol.io/docs/2026-07-28/tools/debugging.md)

## Следующие шаги

> [card] [Создание клиента](https://modelcontextprotocol.io/docs/2026-07-28/develop/build-client.md)
>
> Узнайте, как создать собственный клиент MCP, который сможет подключаться к вашему серверу.

> [card] [Примеры серверов](https://modelcontextprotocol.io/examples.md)
>
> Ознакомьтесь с нашей галереей официальных серверов и реализаций MCP.

> [card] [Руководство по отладке](https://modelcontextprotocol.io/docs/2026-07-28/tools/debugging.md)
>
> Узнайте, как эффективно отлаживать серверы MCP и их интеграции.

> [card] [Разработка с навыками для агентов](https://modelcontextprotocol.io/docs/2026-07-28/develop/build-with-agent-skills.md)
>
> Используйте навыки агента, чтобы помогать помощникам по программированию с использованием искусственного интеллекта при проектировании сервера.


Эта документация создана и размещена на [Mintlify](https://mintlify.com), платформе документации для разработчиков.

## Вопросы для самопроверки

1. Какие два инструмента предоставляет учебный погодный сервер и зачем каждому нужны свои параметры?
2. Почему серверу со `stdio` нельзя писать логи в стандартный вывод? Какой поток подходит для логов?
3. Как клиент узнаёт о погодных инструментах и передаёт серверу аргументы? Нарисуйте последовательность шагов.
4. Как отличить ошибку запуска MCP-сервера от ошибки при обращении к погодному API?
5. Почему тестовый запрос о погоде за пределами США может не дать полезного результата?
