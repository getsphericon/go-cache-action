package example

import (
	"os"
	"strings"
	"testing"
)

// It opens a file of the checkout: go test reuses its result only when the file keeps its time.
func TestTitle(t *testing.T) {
	want, err := os.ReadFile("testdata/title.txt")
	if err != nil {
		t.Fatal(err)
	}
	if got := Title("go cache"); got != strings.TrimSpace(string(want)) {
		t.Fatalf("got %q, want %q", got, want)
	}
}
