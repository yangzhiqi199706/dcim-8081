export const textSeriesZh = {
    title: '批量编号与粘贴',
    series: '连续编号', paste: '粘贴单列',
    order: '排列顺序', rows: '逐行 · 从左到右', columns: '逐列 · 从上到下',
    start: '首条文字', example: 'UPS-01', hint: '末段数字依次加 1，保留前导零。',
    input: '每行一条，可从 Excel 复制一列',
    needNumber: '请输入带数字的文字，例如 UPS-01。',
    tooLarge: '起始编号过大，请缩短数字。',
    oneColumn: '请只粘贴一列文字。',
    multiLine: '请移除单元格内的换行或补全双引号。',
    blank: '第 {n} 行为空，请补齐。',
    mismatch: '需要 {n} 行，当前 {m} 行。',
    preview: '原文字 → 新文字', apply: '确认修改 {n} 项', unchanged: '文字未变化',
};

export const textSeriesEn = {
    title: 'Number or paste labels',
    series: 'Number', paste: 'Paste column',
    order: 'Order', rows: 'Rows · left to right', columns: 'Columns · top to bottom',
    start: 'First label', example: 'UPS-01', hint: 'Increment the last number, keeping leading zeros.',
    input: 'One label per line. Paste one column from Excel.',
    needNumber: 'Include a number, for example UPS-01.',
    tooLarge: 'Use a shorter starting number.',
    oneColumn: 'Paste only one column of labels.',
    multiLine: 'Remove line breaks inside cells or close the double quote.',
    blank: 'Fill in empty row {n}.',
    mismatch: 'Expected {n} rows, got {m}.',
    preview: 'Old label → New label', apply: 'Confirm {n} changes', unchanged: 'No changes',
};
