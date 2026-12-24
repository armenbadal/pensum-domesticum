use std::collections::{BTreeMap, HashMap, HashSet};

use serde::{Deserialize, Serialize};

use super::limits::{CURRENT_FORMAT_VERSION, Limits};

const MAX_TASKS_PER_ASSIGNMENT: usize = 100;
const MAX_TASK_ID_LENGTH: usize = 64;
const MAX_TASK_PROMPT_LENGTH: usize = 1000;
const MAX_CHOICE_OPTIONS: usize = 20;
const MIN_CHOICE_OPTIONS: usize = 2;
const MAX_OPTION_TEXT_LENGTH: usize = 500;
const MAX_TABLE_COLUMNS: usize = 20;
const MAX_TABLE_ROWS: usize = 50;
const MAX_COLUMN_LENGTH: usize = 200;
const MAX_CELL_TEXT_LENGTH: usize = 500;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Workbook {
    #[serde(rename = "formatVersion")]
    pub(crate) format_version: u8,
    pub(crate) solved: bool,
    pub(crate) title: String,
    pub(crate) description: String,
    pub(crate) teacher: Person,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) student: Option<Student>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) verified: Option<Verified>,
    #[serde(rename = "created-at")]
    pub(crate) created_at: String,
    pub(crate) assignments: Vec<Assignment>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Person {
    pub(crate) name: String,
    pub(crate) email: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Student {
    pub(crate) name: String,
    pub(crate) email: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) class: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Verified {
    pub(crate) emoji: String,
}

/// Դասատուի ընտրած ժպտիկները՝ ցածրից բարձր։ Միայն այս արժեքները թույլատրվում են։
pub(crate) const RATING_EMOJIS: [&str; 5] = ["😟", "😐", "🙂", "😊", "🤩"];

/// Ժպտիկ, որ ընտրվում է 1–20 գնահատականից ձևաչափ 1-ի տետրակները բացելիս։
pub(crate) fn rating_emoji_from_grade(grade: u8) -> &'static str {
    match grade {
        0..=5 => RATING_EMOJIS[0],
        6..=10 => RATING_EMOJIS[1],
        11..=14 => RATING_EMOJIS[2],
        15..=17 => RATING_EMOJIS[3],
        _ => RATING_EMOJIS[4],
    }
}

/// Ձևաչափ 1-ի տետրակը (`verified.grade`) վերածում է ձևաչափ 2-ի (`verified.emoji`)։
/// Փոխակերպումից հետո տվյալները միշտ ունեն ընթացիկ ձևաչափը։
pub(crate) fn migrate_legacy_workbook(value: &mut serde_json::Value) -> Result<(), String> {
    let Some(document) = value.as_object_mut() else {
        return Ok(());
    };
    if document
        .get("formatVersion")
        .and_then(serde_json::Value::as_u64)
        != Some(1)
    {
        return Ok(());
    }
    if let Some(verified) = document.get("verified") {
        let grade = verified
            .get("grade")
            .and_then(serde_json::Value::as_u64)
            .filter(|grade| (1..=20).contains(grade))
            .ok_or_else(|| "Տետրակի գնահատականը պետք է լինի 1-ից 20 միջակայքում։".to_string())?;
        document.insert(
            "verified".to_string(),
            serde_json::json!({ "emoji": rating_emoji_from_grade(grade as u8) }),
        );
    }
    document.insert(
        "formatVersion".to_string(),
        serde_json::Value::from(CURRENT_FORMAT_VERSION),
    );
    Ok(())
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct Assignment {
    pub(crate) problem: Vec<ContentBlock>,
    pub(crate) solution: Vec<ContentBlock>,
    #[serde(
        rename = "teacher-comment",
        default,
        skip_serializing_if = "Option::is_none"
    )]
    pub(crate) teacher_comment: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub(crate) tasks: Vec<TaskDefinition>,
    #[serde(
        rename = "task-solutions",
        default,
        skip_serializing_if = "Vec::is_empty"
    )]
    pub(crate) task_solutions: Vec<TaskSolution>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub(crate) enum TaskDefinition {
    Choice {
        id: String,
        prompt: String,
        multiple: bool,
        options: Vec<ChoiceOption>,
        #[serde(rename = "correctAnswers")]
        correct_answers: Vec<String>,
    },
    Table {
        id: String,
        prompt: String,
        columns: Vec<String>,
        rows: Vec<Vec<TableCell>>,
        #[serde(rename = "allowPartial")]
        allow_partial: bool,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct ChoiceOption {
    pub(crate) id: String,
    pub(crate) text: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct TableCell {
    pub(crate) editable: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) text: Option<String>,
    #[serde(rename = "inputType", default, skip_serializing_if = "Option::is_none")]
    pub(crate) input_type: Option<TableCellInputType>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub(crate) answer: Option<String>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum TableCellInputType {
    Text,
    Number,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub(crate) enum TaskSolution {
    Choice {
        #[serde(rename = "taskId")]
        task_id: String,
        selected: Vec<String>,
    },
    Table {
        #[serde(rename = "taskId")]
        task_id: String,
        cells: BTreeMap<String, String>,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "lowercase")]
pub(crate) enum ContentBlock {
    Text { content: String },
    Image { url: String },
    Squared { content: MathGridState },
    Plane { content: PlaneState },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct MathGridState {
    pub(crate) version: u8,
    pub(crate) rows: u32,
    pub(crate) columns: u32,
    pub(crate) cells: String,
    pub(crate) borders: Vec<GridBorder>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct PlaneState {
    pub(crate) version: u8,
    pub(crate) origin: PlaneOrigin,
    pub(crate) points: Vec<PlanePoint>,
    pub(crate) segments: Vec<PlaneSegment>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize)]
pub(crate) struct PlaneOrigin {
    pub(crate) x: i32,
    pub(crate) y: i32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct PlanePoint {
    pub(crate) label: String,
    pub(crate) x: i32,
    pub(crate) y: i32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct PlaneSegment {
    pub(crate) from: String,
    pub(crate) to: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub(crate) struct GridBorder {
    pub(crate) cell: usize,
    pub(crate) edge: GridEdge,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum GridEdge {
    Bottom,
    Left,
}

pub(crate) fn validate_workbook(workbook: &Workbook, limits: &Limits) -> Result<(), String> {
    if workbook.format_version != CURRENT_FORMAT_VERSION {
        return Err("Տետրակի ZIP ձևաչափի տարբերակը չի աջակցվում։".to_string());
    }
    if !is_valid_date(&workbook.created_at) {
        return Err("Տետրակի ստեղծման ամսաթիվը սխալ ձևաչափ ունի։".to_string());
    }
    if workbook.student.is_some() && !workbook.solved {
        return Err("Սովորողի տվյալները թույլատրվում են միայն լուծված տետրակում։".to_string());
    }
    if let Some(verified) = &workbook.verified {
        if !workbook.solved {
            return Err("Գնահատականը թույլատրվում է միայն լուծված տետրակում։".to_string());
        }
        if !RATING_EMOJIS.contains(&verified.emoji.as_str()) {
            return Err("Տետրակի ժպտիկով գնահատականը սխալ է։".to_string());
        }
    }

    for assignment in &workbook.assignments {
        validate_assignment_tasks(assignment)?;
        for block in assignment.problem.iter().chain(&assignment.solution) {
            match block {
                ContentBlock::Squared { content } => validate_math_grid(content, limits)?,
                ContentBlock::Plane { content } => validate_plane(content, limits)?,
                ContentBlock::Text { .. } | ContentBlock::Image { .. } => {}
            }
        }
    }

    Ok(())
}

fn validate_assignment_tasks(assignment: &Assignment) -> Result<(), String> {
    if assignment.tasks.len() > MAX_TASKS_PER_ASSIGNMENT
        || assignment.task_solutions.len() > MAX_TASKS_PER_ASSIGNMENT
    {
        return Err("Առաջադրանքների կամ պատասխանների քանակը սահմանից դուրս է։".to_string());
    }

    let mut definitions = HashMap::new();
    for definition in &assignment.tasks {
        validate_task_definition(definition)?;
        let id = task_id(definition);
        if definitions.insert(id, definition).is_some() {
            return Err("Առաջադրանքների նույնացուցիչները կրկնվում են։".to_string());
        }
    }

    let mut answered = HashSet::new();
    for solution in &assignment.task_solutions {
        let task_id = match solution {
            TaskSolution::Choice { task_id, .. } | TaskSolution::Table { task_id, .. } => task_id,
        };
        if !answered.insert(task_id.as_str()) {
            return Err("Նույն առաջադրանքի համար մի քանի պատասխան կա։".to_string());
        }
        let Some(definition) = definitions.get(task_id.as_str()) else {
            return Err("Պատասխանի համապատասխան առաջադրանքը չի գտնվել։".to_string());
        };
        match (definition, solution) {
            (
                TaskDefinition::Choice {
                    multiple, options, ..
                },
                TaskSolution::Choice { selected, .. },
            ) => {
                if selected.len() > options.len() {
                    return Err("Ընտրված պատասխանների քանակը սխալ է։".to_string());
                }
                if !multiple && selected.len() > 1 {
                    return Err(
                        "Մեկ ճիշտ պատասխանի դեպքում կարելի է ընտրել միայն մեկ տարբերակ։"
                            .to_string(),
                    );
                }
                let option_ids: HashSet<&str> =
                    options.iter().map(|option| option.id.as_str()).collect();
                let mut seen = HashSet::new();
                for answer in selected {
                    if !option_ids.contains(answer.as_str()) {
                        return Err("Ընտրված տարբերակը չի գտնվել առաջադրանքի մեջ։".to_string());
                    }
                    if !seen.insert(answer.as_str()) {
                        return Err("Ընտրված տարբերակները կրկնվում են։".to_string());
                    }
                }
            }
            (TaskDefinition::Table { columns, rows, .. }, TaskSolution::Table { cells, .. }) => {
                for (key, value) in cells {
                    let Some((row, column)) = parse_task_cell_key(key) else {
                        return Err("Աղյուսակի պատասխանի բջիջի հասցեն սխալ է։".to_string());
                    };
                    let Some(cell) = rows.get(row).and_then(|row| row.get(column)) else {
                        return Err(
                            "Աղյուսակի պատասխանը պարունակում է չնախատեսված բջիջ։".to_string()
                        );
                    };
                    if column >= columns.len() || !cell.editable {
                        return Err(
                            "Աղյուսակի պատասխանը պարունակում է չնախատեսված բջիջ։".to_string()
                        );
                    }
                    if value.chars().count() > MAX_CELL_TEXT_LENGTH {
                        return Err("Աղյուսակի բջիջի պատասխանը սխալ է։".to_string());
                    }
                }
            }
            _ => {
                return Err("Պատասխանի տեսակը չի համապատասխանում առաջադրանքի տեսակին։".to_string());
            }
        }
    }

    Ok(())
}

fn task_id(definition: &TaskDefinition) -> &str {
    match definition {
        TaskDefinition::Choice { id, .. } | TaskDefinition::Table { id, .. } => id,
    }
}

fn validate_task_definition(definition: &TaskDefinition) -> Result<(), String> {
    match definition {
        TaskDefinition::Choice {
            id,
            prompt,
            multiple,
            options,
            correct_answers,
        } => {
            if !is_valid_task_id(id) {
                return Err("Ընտրության առաջադրանքի նույնացուցիչը սխալ է։".to_string());
            }
            if prompt.chars().count() > MAX_TASK_PROMPT_LENGTH {
                return Err("Ընտրության առաջադրանքի հարցումը սխալ է։".to_string());
            }
            if options.len() < MIN_CHOICE_OPTIONS || options.len() > MAX_CHOICE_OPTIONS {
                return Err(format!(
                    "Ընտրության առաջադրանքը պետք է ունենա {MIN_CHOICE_OPTIONS}–{MAX_CHOICE_OPTIONS} տարբերակ։"
                ));
            }
            let mut option_ids = HashSet::new();
            for option in options {
                if !is_valid_task_id(&option.id) {
                    return Err("Ընտրության տարբերակի նույնացուցիչը սխալ է։".to_string());
                }
                if !option_ids.insert(option.id.as_str()) {
                    return Err("Ընտրության տարբերակների նույնացուցիչները կրկնվում են։".to_string());
                }
                if option.text.chars().count() > MAX_OPTION_TEXT_LENGTH {
                    return Err("Ընտրության տարբերակի տեքստը սխալ է։".to_string());
                }
            }
            if correct_answers.is_empty() || correct_answers.len() > MAX_CHOICE_OPTIONS {
                return Err("Ճիշտ պատասխանների ցանկը սխալ է։".to_string());
            }
            let mut correct = HashSet::new();
            for answer in correct_answers {
                if !option_ids.contains(answer.as_str()) {
                    return Err(
                        "Ճիշտ պատասխանը պետք է համապատասխանի տարբերակի նույնացուցիչին։".to_string(),
                    );
                }
                if !correct.insert(answer.as_str()) {
                    return Err("Ճիշտ պատասխանները կրկնվում են։".to_string());
                }
            }
            if !multiple && correct_answers.len() != 1 {
                return Err("Մեկ ճիշտ պատասխանի դեպքում պետք է նշվի ճիշտ մեկ տարբերակ։".to_string());
            }
        }
        TaskDefinition::Table {
            id,
            prompt,
            columns,
            rows,
            allow_partial: _,
        } => {
            if !is_valid_task_id(id) {
                return Err("Աղյուսակի առաջադրանքի նույնացուցիչը սխալ է։".to_string());
            }
            if prompt.chars().count() > MAX_TASK_PROMPT_LENGTH {
                return Err("Աղյուսակի առաջադրանքի հարցումը սխալ է։".to_string());
            }
            if columns.is_empty() || columns.len() > MAX_TABLE_COLUMNS {
                return Err(format!(
                    "Աղյուսակը պետք է ունենա 1–{MAX_TABLE_COLUMNS} սյուն։"
                ));
            }
            if columns
                .iter()
                .any(|column| column.chars().count() > MAX_COLUMN_LENGTH)
            {
                return Err("Աղյուսակի սյան վերնագիրը սխալ է։".to_string());
            }
            if rows.is_empty() || rows.len() > MAX_TABLE_ROWS {
                return Err(format!("Աղյուսակը պետք է ունենա 1–{MAX_TABLE_ROWS} տող։"));
            }
            let mut editable_cells = 0usize;
            for (row_index, row) in rows.iter().enumerate() {
                if row.len() != columns.len() {
                    return Err(format!(
                        "Աղյուսակի {}-ին տողի բջիջների քանակը չի համապատասխանում սյուների քանակին։",
                        row_index + 1
                    ));
                }
                for (column_index, cell) in row.iter().enumerate() {
                    if cell.editable {
                        editable_cells += 1;
                        if cell.text.is_some() {
                            return Err("Խմբագրվող բջիջը չպետք է պարունակի text դաշտ։".to_string());
                        }
                        let Some(input_type) = cell.input_type else {
                            return Err("Խմբագրվող բջիջի inputType-ը պետք է լինի text կամ number։"
                                .to_string());
                        };
                        let Some(answer) = &cell.answer else {
                            return Err("Խմբագրվող բջիջի ճիշտ պատասխանը սխալ է։".to_string());
                        };
                        if answer.trim().is_empty() || answer.chars().count() > MAX_CELL_TEXT_LENGTH
                        {
                            return Err("Խմբագրվող բջիջի ճիշտ պատասխանը սխալ է։".to_string());
                        }
                        if input_type == TableCellInputType::Number
                            && parse_task_number(answer).is_none()
                        {
                            return Err("Թվային բջիջի ճիշտ պատասխանը պետք է լինի թիվ։".to_string());
                        }
                    } else {
                        if cell.input_type.is_some() || cell.answer.is_some() {
                            return Err("Չխմբագրվող բջիջը չպետք է պարունակի պատասխան։".to_string());
                        }
                        let Some(text) = &cell.text else {
                            return Err("Չխմբագրվող բջիջի տեքստը սխալ է։".to_string());
                        };
                        if text.chars().count() > MAX_CELL_TEXT_LENGTH {
                            return Err(format!(
                                "Աղյուսակի {}-ին տողի {}-ին բջիջը սխալ ձևաչափ ունի։",
                                row_index + 1,
                                column_index + 1
                            ));
                        }
                    }
                }
            }
            if editable_cells == 0 {
                return Err("Աղյուսակը պետք է ունենա առնվազն մեկ խմբագրվող բջիջ։".to_string());
            }
        }
    }
    Ok(())
}

fn is_valid_task_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= MAX_TASK_ID_LENGTH
        && id
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_' || byte == b'-')
}

fn parse_task_cell_key(key: &str) -> Option<(usize, usize)> {
    let rest = key.strip_prefix('r')?;
    let (row, column) = rest.split_once('c')?;
    if row.is_empty()
        || column.is_empty()
        || !row.bytes().all(|byte| byte.is_ascii_digit())
        || !column.bytes().all(|byte| byte.is_ascii_digit())
    {
        return None;
    }
    Some((row.parse().ok()?, column.parse().ok()?))
}

fn parse_task_number(value: &str) -> Option<f64> {
    let normalized = value.trim().replace(',', ".");
    if normalized.is_empty() {
        return None;
    }
    let number = normalized.parse::<f64>().ok()?;
    number.is_finite().then_some(number)
}

fn validate_math_grid(grid: &MathGridState, limits: &Limits) -> Result<(), String> {
    if grid.version != 2 {
        return Err("Վանդակավոր դաշտի տարբերակը չի աջակցվում։".to_string());
    }
    let rows = grid.rows as usize;
    let columns = grid.columns as usize;
    if rows == 0 || rows > limits.grid_rows {
        return Err("Վանդակավոր դաշտի տողերի քանակը սահմանից դուրս է։".to_string());
    }
    if columns == 0 || columns > limits.grid_columns {
        return Err("Վանդակավոր դաշտի սյուների քանակը սահմանից դուրս է։".to_string());
    }
    let cell_count = rows
        .checked_mul(columns)
        .ok_or_else(|| "Վանդակավոր դաշտի չափերը չափազանց մեծ են։".to_string())?;

    let lines: Vec<&str> = grid.cells.split('\n').collect();
    if lines.len() != rows {
        return Err("Վանդակավոր դաշտի տողերի քանակը չի համապատասխանում բջիջներին։".to_string());
    }
    for line in lines {
        let characters: Vec<char> = line.chars().collect();
        if characters.len() != columns {
            return Err(
                "Վանդակավոր դաշտի սյուների քանակը չի համապատասխանում բջիջներին։".to_string(),
            );
        }
        if characters
            .iter()
            .any(|character| !is_allowed_grid_character(*character))
        {
            return Err("Վանդակավոր դաշտում անթույլատրելի նիշ կա։".to_string());
        }
    }

    if grid.borders.iter().any(|border| border.cell >= cell_count) {
        return Err("Վանդակավոր դաշտի եզրագիծը սահմանից դուրս է։".to_string());
    }

    Ok(())
}

fn validate_plane(plane: &PlaneState, limits: &Limits) -> Result<(), String> {
    if plane.version != 2 {
        return Err("Կոորդինատական հարթության տարբերակը չի աջակցվում։".to_string());
    }
    if !(0..=20).contains(&plane.origin.x) || !(0..=20).contains(&plane.origin.y) {
        return Err("Կոորդինատական հարթության սկզբնակետի դիրքը սահմանից դուրս է։".to_string());
    }
    if plane.points.len() > limits.plane_points {
        return Err("Կոորդինատական հարթության կետերի քանակը սահմանից դուրս է։".to_string());
    }
    if plane.segments.len() > limits.plane_segments {
        return Err("Կոորդինատական հարթության հատվածների քանակը սահմանից դուրս է։".to_string());
    }

    let min_x = -plane.origin.x;
    let max_x = 20 - plane.origin.x;
    let min_y = -plane.origin.y;
    let max_y = 20 - plane.origin.y;
    let mut labels = HashSet::new();
    let mut coordinates = HashSet::new();
    for point in &plane.points {
        if !is_valid_plane_label(&point.label) || !labels.insert(point.label.as_str()) {
            return Err("Կոորդինատական հարթության կետի անվանումը սխալ է։".to_string());
        }
        if point.x < min_x || point.x > max_x || point.y < min_y || point.y > max_y {
            return Err("Կոորդինատական հարթության կետը դուրս է տեսանելի տիրույթից։".to_string());
        }
        if !coordinates.insert((point.x, point.y)) {
            return Err("Կոորդինատական հարթությունում կրկնվող կետ կա։".to_string());
        }
    }

    let mut segment_keys = HashSet::new();
    for segment in &plane.segments {
        if !labels.contains(segment.from.as_str())
            || !labels.contains(segment.to.as_str())
            || segment.from == segment.to
        {
            return Err("Կոորդինատական հարթության հատվածը սխալ է։".to_string());
        }
        let key = if segment.from < segment.to {
            (segment.from.as_str(), segment.to.as_str())
        } else {
            (segment.to.as_str(), segment.from.as_str())
        };
        if !segment_keys.insert(key) {
            return Err("Կոորդինատական հարթությունում կրկնվող հատված կա։".to_string());
        }
    }

    Ok(())
}

fn is_valid_plane_label(label: &str) -> bool {
    let bytes = label.as_bytes();
    if bytes.is_empty() || bytes.len() > 3 || !bytes[0].is_ascii_uppercase() {
        return false;
    }
    match bytes.len() {
        1 => true,
        2 => (b'1'..=b'9').contains(&bytes[1]),
        3 => (b'1'..=b'9').contains(&bytes[1]) && bytes[2].is_ascii_digit(),
        _ => false,
    }
}

fn is_allowed_grid_character(character: char) -> bool {
    character == ' '
        || character.is_ascii_digit()
        || matches!(
            character,
            '+' | '-' | '−' | '*' | '/' | '×' | '÷' | '=' | '(' | ')'
        )
}

fn is_valid_date(value: &str) -> bool {
    let parts: Vec<&str> = value.split('-').collect();
    if parts.len() != 3 || parts[0].len() != 4 || parts[1].len() != 2 || parts[2].len() != 2 {
        return false;
    }
    let Ok(year) = parts[0].parse::<u32>() else {
        return false;
    };
    let Ok(month) = parts[1].parse::<u32>() else {
        return false;
    };
    let Ok(day) = parts[2].parse::<u32>() else {
        return false;
    };
    if year == 0 || !(1..=12).contains(&month) {
        return false;
    }
    let days_in_month = match month {
        2 if year % 400 == 0 || (year % 4 == 0 && year % 100 != 0) => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    (1..=days_in_month).contains(&day)
}
