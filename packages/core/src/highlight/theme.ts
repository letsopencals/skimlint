import type { ThemeRegistrationRaw } from 'shiki';

/**
 * A TextMate theme approximating JetBrains' "Dark" (New UI) scheme, the default in PhpStorm and IntelliJ IDEA:
 * orange keywords and literals, purple variables/properties/constants, blue functions, green strings.
 */
export const IDE_BG = '#1E1F22';
export const IDE_FG = '#BCBEC4';

const KEYWORD = '#CF8E6D';
const STRING = '#6AAB73';
const NUMBER = '#2AACB8';
const COMMENT = '#7A7E85';
const DOC = '#5F826B';
const FUNC = '#56A8F5';
const MEMBER = '#C77DBB';
const TAG = '#D5B778';
const DECORATOR = '#B3AE60';

export const jetbrainsDark: ThemeRegistrationRaw = {
  name: 'jetbrains-dark',
  type: 'dark',
  colors: { 'editor.background': IDE_BG, 'editor.foreground': IDE_FG },
  settings: [
    { settings: { foreground: IDE_FG } },
    { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: COMMENT, fontStyle: 'italic' } },
    { scope: ['comment.block.documentation', 'comment.block.documentation punctuation'], settings: { foreground: DOC, fontStyle: 'italic' } },
    { scope: ['string', 'punctuation.definition.string', 'string.template'], settings: { foreground: STRING } },
    { scope: ['constant.character.escape'], settings: { foreground: KEYWORD } },
    { scope: ['constant.numeric'], settings: { foreground: NUMBER } },
    {
      scope: [
        'keyword', 'storage', 'storage.type', 'storage.modifier', 'keyword.control', 'keyword.other',
        'constant.language', 'support.type.primitive', 'support.type.builtin', 'variable.language',
        'support.function.construct', 'keyword.operator.new', 'keyword.operator.expression',
        'keyword.operator.logical.python', 'entity.name.type.class.php.builtin',
      ],
      settings: { foreground: KEYWORD },
    },
    { scope: ['keyword.operator', 'punctuation'], settings: { foreground: IDE_FG } },
    { scope: ['punctuation.definition.template-expression'], settings: { foreground: KEYWORD } },
    { scope: ['variable.other.php', 'variable.other.global.php', 'punctuation.definition.variable.php', 'variable.parameter.php'], settings: { foreground: MEMBER } },
    { scope: ['variable.other.property', 'variable.other.object.property', 'support.variable.property', 'meta.property-name', 'variable.other.member', 'meta.object-literal.key'], settings: { foreground: MEMBER } },
    { scope: ['constant.other', 'variable.other.constant', 'constant.other.class.php', 'variable.other.enummember'], settings: { foreground: MEMBER, fontStyle: 'italic' } },
    { scope: ['entity.name.function', 'support.function', 'meta.function-call entity.name.function', 'entity.name.function.member'], settings: { foreground: FUNC } },
    { scope: ['support.function.construct.php', 'support.function.isset'], settings: { foreground: KEYWORD } },
    { scope: ['entity.name.type', 'entity.name.class', 'support.class', 'entity.other.inherited-class', 'support.type'], settings: { foreground: IDE_FG } },
    { scope: ['entity.name.tag', 'support.class.component'], settings: { foreground: TAG } },
    { scope: ['entity.other.attribute-name'], settings: { foreground: IDE_FG } },
    { scope: ['meta.decorator', 'entity.name.function.decorator', 'punctuation.decorator', 'storage.type.annotation', 'meta.attribute.php'], settings: { foreground: DECORATOR } },
  ],
};
