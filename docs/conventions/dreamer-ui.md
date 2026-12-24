# Dreamer UI components

A one-page reference to the component library. Check `src/components` and `src/ui` first (`CLAUDE.md` "Shared components first, then Dreamer UI"), and the installed version in `node_modules/@moondreamsdev/dreamer-ui/dist/src/components` when a prop here looks out of date.

All components are imported from `@moondreamsdev/dreamer-ui/components`.

## Available Components

### Display Components

- **Accordion**: Collapsible content sections with expand/collapse functionality.
- **Avatar**: Display user profile pictures with 12 pre-defined cartoon-like avatars inspired by Moon Dreams Dev.
- **Badge**: Small status indicators and labels for highlighting information.
- **Carousel**: Interactive slideshow component for displaying multiple items.
- **Code**: Inline code snippets with syntax highlighting.
- **Code Block**: Syntax-highlighted code display with TypeScript support, copy, and fullscreen.
- **Disclosure**: Collapsible content component with accessible expand/collapse functionality.
- **Dynamic List**: Interactive list component with add, delete, and reorder functionality via drag-and-drop or buttons.
- **Table**: Data table component with sorting, selection, custom cells, and responsive design.

### Overlay Components

- **Action Modal**: Modal component with built-in action buttons for confirmations and forms.
- **Drawer**: Sliding panel component that appears from the side of the screen.
- **Modal**: Overlay component for forms, confirmations, and interactive content.
- **Popover**: Floating content container that appears relative to a trigger element.

### Form Components

- **Button**: Versatile button component with multiple variants, sizes, and states. Its variant's colour (`text-primary` on `tertiary`) wins over a plain `text-*` passed in `className`, so a colour that must hold is written with `!` (`text-muted-foreground/50!`) and checked in the browser by computed colour, never from the class list (Pinch reorder: a "quieter" grip shipped near-black).
- **Calendar**: Comprehensive calendar component supporting single date and range selection with multiple views.
- **Date input**: never a raw `Input type='date'`; use `@/components/DateInput` (a form factory field is `createDateInputField`), which draws the format as a placeholder while empty since phones show an empty date box blank. `className` styles the input, `wrapperClassName` sizes the field (`w-44`, `flex-1`), `errorMessage` draws under it.
- **Checkbox**: Not used: `@/components/AppCheckbox` replaces it (ESLint refuses the import), so every tick takes the app theme's shape and weight.
- **Clickable**: Generic clickable wrapper component with hover and focus states.
- **Form**: Flexible form component using factory pattern with built-in validation and state management.
- **Input**: Flexible input component with validation states and different types.
- **Label**: Form label component with proper accessibility attributes.
- **Radio Group**: Group of radio buttons for single selection from multiple options.
- **Select**: Dropdown selection component with search and keyboard navigation. Never imported directly: use `@/components/AppSelect`, which takes the same props and floats the list so a drawer or modal never cuts it off.
- **Slider**: Range input component for selecting numeric values.
- **Textarea**: Multi-line text input with auto-expand and character limit features.
- **Toggle**: Switch component for boolean states and settings.

### Feedback Components

- **Callout**: Not used in this repo (lint refuses it): its text colours are fixed for dark mode. Use `@/components/InlineNotice`.
- **Error Boundary**: React error boundary component that catches JavaScript errors and displays fallback UI.
- **Help Icon**: Help icon component that combines InfoCircled icon with tooltip for contextual assistance.
- **Skeleton**: Loading placeholders that mimic the structure of your content.
- **Toast**: Notification component for displaying temporary messages.
- **Tooltip**: Contextual information component that appears on hover or focus.

### Layout Components

- **Card**: Flexible container component that supports images, different screen sizes, and customizable padding.
- **Panel**: Flexible container component for grouping related content.
- **Scroll Area**: Custom scrollable area with styled scrollbars.
- **Separator**: Visual divider component for separating content sections.

### Navigation Components

- **Dropdown Menu**: Contextual menu component with keyboard navigation and accessibility.
- **Pagination**: Navigation component for dividing content across multiple pages.
- **Tabs**: Tabbed interface component for organizing content into sections.

## Exceptions

Two hooks are exported from different paths:

- **useToast**: Import from \`@moondreamsdev/dreamer-ui/hooks\` - Hook for displaying toast notifications. Requires \`ToastProvider\` to be wrapped around your app.
- **useActionModal**: Import from \`@moondreamsdev/dreamer-ui/hooks\` - Hook for displaying action modals with confirmation dialogs. Requires \`ActionModalProvider\` to be wrapped around your app.

### Providers

Import providers from \`@moondreamsdev/dreamer-ui/providers\`:

- **ToastProvider**: Required for \`useToast\` hook. Wrap your app to enable toast notifications.
- **ActionModalProvider**: Required for \`useActionModal\` hook. Wrap your app to enable action modals.
- **DreamerUIProvider**: Combines Dreamer UI's own `ThemeProvider` with `ToastProvider` and `ActionModalProvider`. The site does not use it: `App.tsx` nests `ToastProvider` and `ActionModalProvider` inside `@contexts/SiteThemeContext`, which serves Dreamer UI's `ThemeContext` (so `useTheme` works everywhere) with Auto / Light / Dark / Sunset (Sunset is the site's own: Dreamer UI's `theme` reads the light or dark in effect, and `useSiteTheme` gives the full choice and the switch times). Dreamer UI's provider saved an explicit light or dark on the first tap of its toggle and never went back to the device, and it set the class after first paint. Theme choice lives in the side menu's `ThemePicker`; `index.html` applies it before paint from the same `moondreams-theme` key, and for Sunset from `moondreams-sunset-minutes` (today's sunrise and sunset, which the app stores). Sunset's times come from the person's rounded position when they allow it (kept only on the device, used while the device stays in the zone it was taken in) and otherwise from the device's time zone's principal city (`loadTimeZoneCoordinates`, the bundled public-domain tz table) through `getSunTimes`. A throwaway harness page may still use `DreamerUIProvider`.

## Component Factories

Some components use factory patterns for type-safe creation:

- **FormFactories**: Import from \`@moondreamsdev/dreamer-ui/components\` - Provides factory functions (input, textarea, select, checkbox, radio) for creating form fields. See factories.ts for implementation details.
- **DropdownMenuFactories**: Import from \`@moondreamsdev/dreamer-ui/components\` - Provides factory functions (option, group, separator, custom) for creating dropdown menu items. See factories.ts for implementation details.

## Utilities

- **join**: Import from `@moondreamsdev/dreamer-ui/utils` - Utility function for conditionally joining class names.
- **A row that overrides a `Button`'s horizontal padding writes `px-N!`.** `Button` doesn't merge classes, so the library's own `px-4` wins over a plain `px-1` or `px-3` without any warning (and of two gaps on one button the larger wins, so a variant sets only its own), so a row drawn for a 4px inset sat 12px off its card's heading (design review, the pipeline dashboard). A `Button` shown at only some screen sizes takes its show/hide class on a wrapper, never on itself, and is checked hidden at the other sizes.
- **A `Button` working on something shows a spinner beside its words, not `loading`.** `loading` swaps the label for animated dots and leaves the button with no accessible name. Draw a spinning `LoaderCircle` and the words ("Updating…") as separate children, set `aria-disabled` and drop the tap while it works, and hold the width with a `min-w-*` (`VersionLabel`; design review, update buttons).
