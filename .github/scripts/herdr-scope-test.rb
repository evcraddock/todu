require 'fileutils'
require 'tmpdir'
require_relative 'herdr-scope'

def tree(files)
  files.each do |path, content|
    FileUtils.mkdir_p(File.dirname(path))
    content.nil? ? FileUtils.rm_f(path) : File.write(path, content)
  end
  git('add', '-A')
  git('write-tree').strip
end

Dir.mktmpdir do |dir|
  Dir.chdir(dir) do
    git('init', '-q')
    ci = '.github/workflows/ci.yml'
    src = 'packages/herdr-todu/mod/main.js'
    note = '.changeset/release.md'
    workflow = { 'jobs' => { 'check' => { 'steps' => [{ 'name' => 'Build', 'run' => 'make all' }] }, 'desktop' => { 'runs-on' => 'matrix.os', 'strategy' => { 'matrix' => { 'include' => [{ 'os' => 'macos-15', 'arch' => 'arm64' }] } }, 'steps' => ['build'] } } }.to_yaml
    base = tree({ ci => workflow, src => 'original', 'packages/core/shared' => 'original' })
    cases = [
      [true, { src => 'new' }],
      [true, { src => nil }],
      [false, { src => 'new', 'packages/core/shared' => nil }],
      [false, { src => 'new', ci => workflow.sub('macos-15', 'macos-other') }],
      [false, { src => 'new', ci => workflow.sub('build', 'different-step') }],
      [false, { src => 'new', ci => workflow.sub('make all', 'make something-else') }],
      [false, { src => 'new', ci => workflow.sub('strategy:', 'old-strategy:') }],
      [true, { note => "---\n'@todu/herdr-todu': patch\n---\nHerdr fix.\n" }],
      [false, { src => 'new', note => "---\n'@todu/herdr-todu': patch\n'@todu/core': patch\n---\nShared.\n" }],
    ]
    cases.each do |expected, edits|
      git('read-tree', '--reset', '-u', base)
      raise "Incorrect scope: #{edits.keys}" unless herdr_only?(base, tree(edits)) == expected
    end
    puts 'CI scope cases passed.'
  end
end
