const preset = (color, aliases) => Object.freeze({ color, aliases: Object.freeze(aliases.split('|')) });

export const STATUS_COLOR_PRESETS = Object.freeze({
	backlog: preset(
		'#8b95a5',
		'backlog|inbox|open|opened|new|todo|to do|not started|unstarted|ideas|idea|planned|planning|draft|drafts|бэклог|беклог|входящие|входящее|входящий|открыто|открыт|открыта|открытые|новое|новый|новая|новые|сделать|к выполнению|не начато|идеи|идея|запланировано|планирование|черновик|черновики',
	),
	ready: preset(
		'#8fa9f3',
		'ready|ready to start|ready for work|ready for development|ready for dev|selected|selected for development|selected for work|queued|queue|next|up next|к работе|готово к работе|готов к работе|готова к работе|готово к разработке|готов к разработке|готова к разработке|отобрано|выбрано|в очереди|очередь|следующее|следующие',
	),
	progress: preset(
		'#c0a0f6',
		'in progress|doing|work in progress|wip|working|active|started|development|in development|developing|implementation|implementing|investigation|investigating|processing|ongoing|в работе|работаю|делаем|делаю|выполняется|выполнение|активно|активный|начато|разработка|в разработке|реализация|в реализации|исследование|в исследовании|расследование|обработка|в обработке',
	),
	review: preset(
		'#e1bb70',
		'review|in review|under review|code review|peer review|ready for review|qa|testing|test|in testing|verification|validation|acceptance testing|на проверке|проверка|на ревью|ревью|код ревью|готово к проверке|готово к ревью|тестирование|на тестировании|в тестировании|тест|на тесте|верификация|валидация|приемочное тестирование',
	),
	done: preset(
		'#7abca0',
		'done|closed|close|resolved|complete|completed|finished|fixed|delivered|released|shipped|implemented|verified|accepted|approved|готово|готов|готова|готовы|закрыто|закрыт|закрыта|закрыты|выполнено|выполнен|выполнена|выполнены|завершено|завершен|завершена|завершены|решено|решен|решена|решены|исправлено|исправлен|исправлена|исправлены|доставлено|выпущено|реализовано|проверено|принято|одобрено',
	),
	blocked: preset(
		'#dc7f89',
		'blocked|blocker|impediment|impeded|stuck|failed|failure|error|rejected|needs attention|заблокировано|заблокирован|заблокирована|заблокированы|блокировано|блокер|блокировка|препятствие|застряло|ошибка|сбой|неуспешно|отклонено|отклонен|отклонена|требует внимания',
	),
	waiting: preset(
		'#d3a076',
		'waiting|pending|on hold|hold|waiting for input|waiting for response|waiting for approval|awaiting approval|awaiting response|waiting for customer|waiting for vendor|ожидание|ожидает|в ожидании|на ожидании|приостановлено|приостановлен|приостановлена|ожидает ответа|ожидание ответа|ожидает согласования|на согласовании|ожидает клиента|ожидает поставщика',
	),
	deferred: preset(
		'#9b95aa',
		'deferred|later|someday|on ice|postponed|parked|paused|отложено|отложен|отложена|отложены|позже|когда нибудь|при случае|заморожено|заморожен|заморожена|на паузе',
	),
	archive: preset(
		'#8b95a5',
		"archive|archived|cancelled|canceled|abandoned|obsolete|wont do|won’t do|won't do|duplicate|duplicates|архив|в архиве|архивировано|архивирован|архивная|отменено|отменен|отменена|отменены|неактуально|устарело|устаревшее|не будем делать|дубликат|дубликаты",
	),
});

function normalize(value) {
	return String(value ?? '')
		.normalize('NFKC')
		.toLowerCase()
		.replace(/ё/g, 'е')
		.replace(/^\s*(?:status|статус)\s*[:—-]\s*/u, '')
		.replace(/\s*[([][^()[\]]*[)\]]\s*$/u, '')
		.replace(/[^\p{L}\p{N}]+/gu, ' ')
		.trim()
		.replace(/\s+/g, ' ');
}
const families = new Map();
for (const [name, group] of Object.entries(STATUS_COLOR_PRESETS))
	for (const alias of group.aliases) {
		const key = normalize(alias);
		if (families.has(key) && families.get(key) !== name) throw new Error('Ambiguous status color alias');
		families.set(key, name);
	}

export function inferStatusColor(label, values = [], category = null) {
	const represented = new Set(values.map((value) => families.get(normalize(value))).filter(Boolean));
	const title = families.get(normalize(label));
	if (represented.size > 1 || (title && represented.size && !represented.has(title)))
		return STATUS_COLOR_PRESETS.backlog.color;
	const family =
		title ?? [...represented][0] ?? { new: 'backlog', indeterminate: 'progress', done: 'done' }[category];
	return (STATUS_COLOR_PRESETS[family] ?? STATUS_COLOR_PRESETS.backlog).color;
}

export function resolveColumnColor(column, category = null) {
	return /^#[a-f\d]{6}$/i.test(column.color ?? '')
		? column.color
		: inferStatusColor(column.label, column.values ?? [], category);
}
