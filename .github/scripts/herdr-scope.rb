# Classify the entire change, including deletions and both sides of renames.
require 'json'
require 'open3'
require 'yaml'

def git(*args)
  output, status = Open3.capture2('git', *args)
  raise 'Cannot determine changed files' unless status.success?
  output
end

def native_targets(ref)
  ci = YAML.safe_load(git('show', "#{ref}:.github/workflows/ci.yml"), aliases: true)
  jobs = ci.fetch('jobs')
  targets = jobs.values_at('desktop', 'desktop_mac').compact.flat_map do |job|
    matrix = job.fetch('strategy').fetch('matrix')
    return nil unless matrix.keys == ['include']
    matrix.fetch('include').map { |target| [target, job.reject { |k, _| %w[name strategy needs if].include?(k) }] }
  end
  [ci.values_at('env', 'defaults', 'permissions'), targets]
end

def herdr_changeset?(path, base, head)
  return false unless path.match?(%r{\A\.changeset/[^/]+\.md\z}) && path != '.changeset/README.md'
  [base, head].all? do |ref|
    content, status = Open3.capture2e('git', 'show', "#{ref}:#{path}")
    next true unless status.success? # Added or removed at this revision.
    header = content[/\A---\r?\n(.*?)\r?\n---(?:\r?\n|\z)/m, 1]
    next false unless header
    data = YAML.safe_load(header)
    data.is_a?(Hash) && data.keys == ['@todu/herdr-todu'] && %w[patch minor major].include?(data.values.first)
  end
end

def shared_lock(ref)
  lock = JSON.parse(git('show', "#{ref}:package-lock.json"))
  lock.fetch('packages').delete_if { |key, _| key == 'packages/herdr-todu' || key.start_with?('packages/herdr-todu/node_modules/') }
  lock
end

def herdr_only?(base, head)
  return false if base.empty? || head.empty? || base.match?(/\A0+\z/)
  paths = git('diff', '--no-renames', '--name-only', '-z', base, head).split("\0")
  return false unless paths.any? { |p| p.start_with?('packages/herdr-todu/') || herdr_changeset?(p, base, head) }
  paths.all? do |p|
    case p
    when %r{\Apackages/herdr-todu/}, 'README.md', 'docs/CONTRIBUTING.md', '.github/scripts/herdr-scope.rb', '.github/scripts/herdr-scope-test.rb', '.github/scripts/check-herdr.sh', 'scripts/desktop-release.test.ts'
      true
    when '.github/workflows/ci.yml'
      # Routing-only changes do not change the native desktop build/test steps.
      before = native_targets(base)
      !before.nil? && before == native_targets(head)
    when 'package-lock.json'
      shared_lock(base) == shared_lock(head)
    else
      herdr_changeset?(p, base, head)
    end
  end
end

puts(herdr_only?(*ARGV) ? 'herdr' : 'full') if $PROGRAM_NAME == __FILE__
