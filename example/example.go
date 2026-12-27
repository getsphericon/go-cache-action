// Package example is what the self-test of the action builds.
package example

import (
	"golang.org/x/text/cases"
	"golang.org/x/text/language"
)

// Title returns s in title case.
func Title(s string) string {
	return cases.Title(language.English).String(s)
}
